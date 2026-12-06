import express, { type NextFunction, type Request, type Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  AuthRateLimiter,
  buildStudyRecommendations,
  extractBearerToken,
  findTamperingFields,
  isValidUuid,
  normalizeEmailKey,
  type AuthGateAction,
  type VerifiedStudent,
} from "./security.ts";

export interface AuthenticatedRequest extends Request {
  student?: VerifiedStudent;
  accessToken?: string;
}

export interface AuthVerificationResult {
  user: VerifiedStudent | null;
  error?: string;
}

export interface BackendDeps {
  verifyToken?: (token: string) => Promise<AuthVerificationResult>;
  createScopedClient?: (token: string) => SupabaseClient;
  rateLimiter?: AuthRateLimiter;
}

const DEFAULT_SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  "https://xqvlghfofdwttlynlnrq.supabase.co";

const DEFAULT_SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  "sb_publishable_R-2mXy1o9OunUAeCo3p5tw_YWb1mviA";

function createDefaultScopedClient(token: string): SupabaseClient {
  return createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

async function defaultVerifyToken(token: string): Promise<AuthVerificationResult> {
  const client = createDefaultScopedClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    return {
      user: null,
      error: error?.message || "Invalid or expired session token.",
    };
  }
  return {
    user: {
      id: data.user.id,
      email: data.user.email || "",
      // Never trust user_metadata or client role claims; EduVance is strictly student-only
      role: "student",
    },
  };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

export function createApiApp(deps: BackendDeps = {}) {
  const app = express();
  const rateLimiter = deps.rateLimiter || new AuthRateLimiter();
  const verifyToken = deps.verifyToken || defaultVerifyToken;
  const createScopedClient = deps.createScopedClient || createDefaultScopedClient;

  // Baseline HTTP security headers (iframe-compatible: avoids X-Frame-Options: DENY)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    next();
  });

  app.use(express.json({ limit: "256kb" }));

  // Ensure API responses are never cached by intermediaries or browsers
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Reject client payloads attempting role escalation or verified record tampering
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
      const tampered = findTamperingFields(req.body);
      if (tampered.length > 0) {
        res.status(400).json({
          error: `Prohibited protected fields in client request: ${tampered.join(", ")}`,
        });
        return;
      }
    }
    next();
  });

  const requireStudent = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: "Authentication token required." });
      return;
    }
    try {
      const verified = await verifyToken(token);
      if (!verified.user) {
        res
          .status(401)
          .json({ error: verified.error || "Session verification failed." });
        return;
      }
      req.student = {
        id: verified.user.id,
        email: verified.user.email,
        role: "student",
      };
      req.accessToken = token;
      next();
    } catch {
      res.status(401).json({ error: "Unable to verify session." });
    }
  };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, platform: "EduVance", mode: "student-only-self-paced" });
  });

  // Authentication Rate-Limit Gate (login, signup, forgot-password, resend verification)
  app.post("/api/auth/gate", async (req: Request, res: Response) => {
    const rawAction = String(req.body?.action || "signin");
    const allowedActions: AuthGateAction[] = ["signin", "signup", "forgot", "resend"];
    if (!allowedActions.includes(rawAction as AuthGateAction)) {
      res.status(400).json({ error: "Unsupported authentication gate action." });
      return;
    }
    const action = rawAction as AuthGateAction;
    const email = normalizeEmailKey(req.body?.email);
    const ip = getClientIp(req);
    const phase = req.body?.phase === "reset" ? "reset" : "attempt";

    if (phase === "reset") {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        res.status(401).json({ error: "Verified session required to reset limiter." });
        return;
      }
      const verified = await verifyToken(token);
      if (!verified.user) {
        res.status(401).json({ error: "Invalid session token." });
        return;
      }
      rateLimiter.reset(action, ip, verified.user.email || email);
      res.json({ ok: true, reset: true });
      return;
    }

    const decision = rateLimiter.consume(action, ip, email);
    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      res.status(429).json({
        allowed: false,
        retryAfterSeconds: decision.retryAfterSeconds,
        error: `Too many ${action} attempts. Please wait ${decision.retryAfterSeconds} seconds before trying again.`,
      });
      return;
    }

    res.json({
      allowed: true,
      remaining: decision.remaining,
      limit: decision.limit,
    });
  });

  // Verified Session Identity Inspection
  app.get(
    "/api/me/session",
    requireStudent,
    (req: AuthenticatedRequest, res: Response) => {
      res.json({
        student: {
          id: req.student!.id,
          email: req.student!.email,
          role: "student",
        },
      });
    },
  );

  // Enroll in preconfigured published course
  app.post(
    "/api/courses/:courseId/enroll",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const { courseId } = req.params;
      if (!isValidUuid(courseId)) {
        res.status(400).json({ error: "Invalid course identifier." });
        return;
      }
      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client.rpc("lms_enroll_in_course", {
        p_course_id: courseId,
      });
      if (error) {
        res.status(403).json({ error: error.message });
        return;
      }
      res.json({ enrolledCourseId: data });
    },
  );

  // Toggle / verify lesson completion via Postgres RPC
  app.post(
    "/api/lessons/:lessonId/progress",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const { lessonId } = req.params;
      if (!isValidUuid(lessonId)) {
        res.status(400).json({ error: "Invalid lesson identifier." });
        return;
      }
      if (typeof req.body?.completed !== "boolean") {
        res.status(400).json({ error: "Boolean 'completed' status is required." });
        return;
      }
      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client.rpc("lms_set_lesson_progress", {
        p_lesson_id: lessonId,
        p_completed: req.body.completed,
      });
      if (error) {
        res.status(403).json({ error: error.message });
        return;
      }
      res.json({ progress: data });
    },
  );

  // Backend Quiz / Assessment Submission & Scoring Proxy
  app.post(
    "/api/assessments/:assessmentId/submit",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const { assessmentId } = req.params;
      if (!isValidUuid(assessmentId)) {
        res.status(400).json({ error: "Invalid assessment identifier." });
        return;
      }
      const answers = req.body?.answers;
      if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
        res.status(400).json({ error: "Answers object map is required." });
        return;
      }
      const sanitizedAnswers: Record<string, string> = {};
      for (const [qId, choice] of Object.entries(answers)) {
        if (!isValidUuid(qId)) {
          res.status(400).json({ error: `Invalid question identifier: ${qId}` });
          return;
        }
        if (typeof choice !== "string" || choice.trim().length > 500) {
          res.status(400).json({ error: "Each answer must be a non-empty string choice." });
          return;
        }
        sanitizedAnswers[qId] = choice.trim();
      }

      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client.rpc("lms_submit_assessment_attempt", {
        p_assessment_id: assessmentId,
        p_answers: sanitizedAnswers,
      });
      if (error) {
        res.status(403).json({ error: error.message });
        return;
      }
      res.json({ result: data });
    },
  );

  // Verified Certificate Issuance (checks 100% lessons + passing assessments)
  app.post(
    "/api/courses/:courseId/certificate",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const { courseId } = req.params;
      if (!isValidUuid(courseId)) {
        res.status(400).json({ error: "Invalid course identifier." });
        return;
      }
      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client.rpc("lms_issue_verified_certificate", {
        p_course_id: courseId,
      });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ certificate: data });
    },
  );

  // Deduplicated Server-Verified Reminder Sync
  app.post(
    "/api/reminders/sync",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client.rpc("lms_sync_due_reminders");
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ created: Number(data || 0) });
    },
  );

  // Content Quality Control: Report incorrect or outdated material/question
  app.post(
    "/api/materials/report",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const courseId = req.body?.courseId;
      const materialId = req.body?.materialId || null;
      const lessonId = req.body?.lessonId || null;
      const assessmentId = req.body?.assessmentId || null;
      const issueCategory = String(req.body?.issueCategory || "").trim();
      const description = String(req.body?.description || "").trim();

      if (!isValidUuid(courseId)) {
        res.status(400).json({ error: "Valid subject ID is required." });
        return;
      }
      if (materialId && !isValidUuid(materialId)) {
        res.status(400).json({ error: "Invalid material reference." });
        return;
      }
      if (lessonId && !isValidUuid(lessonId)) {
        res.status(400).json({ error: "Invalid lesson reference." });
        return;
      }
      if (assessmentId && !isValidUuid(assessmentId)) {
        res.status(400).json({ error: "Invalid assessment reference." });
        return;
      }
      const validCategories = new Set([
        "incorrect_material",
        "broken_link",
        "outdated_content",
        "question_error",
        "other",
      ]);
      if (!validCategories.has(issueCategory)) {
        res.status(400).json({ error: "Choose a valid issue category." });
        return;
      }
      if (description.length < 10 || description.length > 2000) {
        res.status(400).json({
          error: "Describe the issue clearly using 10 to 2000 characters.",
        });
        return;
      }

      const client = createScopedClient(req.accessToken!);
      const { data, error } = await client
        .from("lms_content_reports")
        .insert({
          // Always derive reporter_id from verified JWT, never client body
          reporter_id: req.student!.id,
          course_id: courseId,
          material_id: materialId,
          lesson_id: lessonId,
          assessment_id: assessmentId,
          issue_category: issueCategory,
          description,
        })
        .select("id, status, created_at")
        .maybeSingle();

      if (error || !data) {
        res.status(403).json({
          error: error?.message || "Could not submit content issue report.",
        });
        return;
      }
      res.status(201).json({ report: data });
    },
  );

  // Read-only Automated Study Recommendations (never modifies grades or DB records)
  app.post(
    "/api/recommendations",
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      const courses = Array.isArray(req.body?.courses) ? req.body.courses : [];
      const upcomingDeadlines = Array.isArray(req.body?.upcomingDeadlines)
        ? req.body.upcomingDeadlines
        : [];
      const recommendations = buildStudyRecommendations({
        courses: courses.slice(0, 50),
        upcomingDeadlines: upcomingDeadlines.slice(0, 50),
      });
      res.json({ recommendations, readOnly: true });
    },
  );

  return app;
}
