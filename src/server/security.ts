export type AuthGateAction = "signin" | "signup" | "forgot" | "resend";

export interface VerifiedStudent {
  id: string;
  email: string;
  role: "student";
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
}

interface RuleConfig {
  maxAttempts: number;
  windowMs: number;
}

const AUTH_RULES: Record<AuthGateAction, RuleConfig> = {
  signin: { maxAttempts: 5, windowMs: 5 * 60 * 1000 },
  signup: { maxAttempts: 4, windowMs: 10 * 60 * 1000 },
  forgot: { maxAttempts: 3, windowMs: 10 * 60 * 1000 },
  resend: { maxAttempts: 3, windowMs: 10 * 60 * 1000 },
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function normalizeEmailKey(email: unknown): string {
  return typeof email === "string"
    ? email.trim().toLowerCase().slice(0, 320)
    : "";
}

export function extractBearerToken(headerValue?: string | string[]): string | null {
  if (!headerValue || Array.isArray(headerValue)) return null;
  const trimmed = headerValue.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return null;
  const token = trimmed.slice(7).trim();
  return token.length >= 10 ? token : null;
}

const MAX_RATE_LIMIT_BUCKETS = 5000;
const MAX_RULE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Sliding-window rate limiter preventing credential stuffing, password-reset spam,
 * and API abuse across authentication and grading endpoints.
 */
export class AuthRateLimiter {
  private buckets = new Map<string, number[]>();

  private key(action: string, scope: string): string {
    return `${action}:${scope}`;
  }

  private prune(bucketKey: string, windowMs: number, now: number): number[] {
    const existing = this.buckets.get(bucketKey) || [];
    const recent = existing.filter((ts) => now - ts < windowMs);
    if (recent.length > 0) {
      this.buckets.set(bucketKey, recent);
    } else {
      this.buckets.delete(bucketKey);
    }
    return recent;
  }

  private evictStale(now: number): void {
    if (this.buckets.size <= 2000) return;
    for (const [key, timestamps] of this.buckets.entries()) {
      const recent = timestamps.filter((ts) => now - ts < MAX_RULE_WINDOW_MS);
      if (recent.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, recent);
      }
    }
    while (this.buckets.size > MAX_RATE_LIMIT_BUCKETS) {
      const oldestKey = this.buckets.keys().next().value;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }

  consume(
    action: AuthGateAction,
    ip: string,
    email?: string,
    now = Date.now(),
  ): RateLimitDecision {
    this.evictStale(now);
    const rule = AUTH_RULES[action] || AUTH_RULES.signin;
    const normalizedEmail = normalizeEmailKey(email);
    const safeIp = String(ip || "unknown").trim().slice(0, 64) || "unknown";
    const scopes = [`ip:${safeIp}`];
    if (normalizedEmail) {
      scopes.push(`acct:${normalizedEmail}`);
    }

    let maxUsed = 0;
    let earliestTs = now;

    for (const scope of scopes) {
      const bucketKey = this.key(action, scope);
      const recent = this.prune(bucketKey, rule.windowMs, now);
      if (recent.length >= rule.maxAttempts) {
        const oldest = recent[0] ?? now;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((oldest + rule.windowMs - now) / 1000),
        );
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
          limit: rule.maxAttempts,
        };
      }
      if (recent.length > maxUsed) {
        maxUsed = recent.length;
        earliestTs = recent[0] ?? now;
      }
    }

    for (const scope of scopes) {
      const bucketKey = this.key(action, scope);
      const recent = this.prune(bucketKey, rule.windowMs, now);
      recent.push(now);
      this.buckets.set(bucketKey, recent);
    }

    const remaining = Math.max(0, rule.maxAttempts - (maxUsed + 1));
    return {
      allowed: true,
      remaining,
      retryAfterSeconds:
        remaining === 0
          ? Math.max(1, Math.ceil((earliestTs + rule.windowMs - now) / 1000))
          : 0,
      limit: rule.maxAttempts,
    };
  }

  reset(action: AuthGateAction, ip: string, email?: string): void {
    const normalizedEmail = normalizeEmailKey(email);
    const safeIp = String(ip || "unknown").trim().slice(0, 64) || "unknown";
    this.buckets.delete(this.key(action, `ip:${safeIp}`));
    if (normalizedEmail) {
      this.buckets.delete(this.key(action, `acct:${normalizedEmail}`));
    }
  }
}

const FORBIDDEN_CLIENT_KEYS = new Set([
  "role",
  "score",
  "grade",
  "graded_at",
  "percentage",
  "passed",
  "verified",
  "server_verified",
  "student_id",
  "user_id",
  "reporter_id",
  "issued_at",
]);

export function findTamperingFields(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  return Object.keys(payload).filter((key) => FORBIDDEN_CLIENT_KEYS.has(key));
}

export interface StudyRecommendationInput {
  courses: Array<{
    id: string;
    title: string;
    lessonsTotal: number;
    lessonsCompleted: number;
  }>;
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    courseTitle: string;
    dueAt: string;
    submitted: boolean;
  }>;
}

export interface StudyRecommendation {
  id: string;
  priority: "high" | "medium" | "low";
  category: "deadline" | "lesson";
  title: string;
  reason: string;
  courseId?: string;
}

function clampNonNegativeInt(value: unknown, max = 10000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.floor(n));
}

export function sanitizeStudyRecommendationInput(
  rawCourses: unknown,
  rawDeadlines: unknown,
): StudyRecommendationInput {
  const coursesList = Array.isArray(rawCourses) ? rawCourses.slice(0, 50) : [];
  const deadlinesList = Array.isArray(rawDeadlines)
    ? rawDeadlines.slice(0, 50)
    : [];

  const courses: StudyRecommendationInput["courses"] = [];
  for (const item of coursesList) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = String(record.id ?? "").trim().slice(0, 100);
    const title = String(record.title ?? "Subject").trim().slice(0, 160) || "Subject";
    if (!id) continue;
    const lessonsTotal = clampNonNegativeInt(record.lessonsTotal, 5000);
    const lessonsCompleted = Math.min(
      lessonsTotal,
      clampNonNegativeInt(record.lessonsCompleted, 5000),
    );
    courses.push({ id, title, lessonsTotal, lessonsCompleted });
  }

  const upcomingDeadlines: StudyRecommendationInput["upcomingDeadlines"] = [];
  for (const item of deadlinesList) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = String(record.id ?? "").trim().slice(0, 100);
    const title = String(record.title ?? "Assignment").trim().slice(0, 160) || "Assignment";
    const courseTitle =
      String(record.courseTitle ?? "Subject").trim().slice(0, 160) || "Subject";
    const dueAt = String(record.dueAt ?? "").trim().slice(0, 64);
    if (!id || !dueAt) continue;
    upcomingDeadlines.push({
      id,
      title,
      courseTitle,
      dueAt,
      submitted: Boolean(record.submitted),
    });
  }

  return { courses, upcomingDeadlines };
}

/**
 * Generates deterministic, read-only study recommendations strictly from
 * student subjects, lessons, and deadlines without altering records.
 */
export function buildStudyRecommendations(
  input: StudyRecommendationInput,
  now = Date.now(),
): StudyRecommendation[] {
  const recs: StudyRecommendation[] = [];

  for (const task of input.upcomingDeadlines) {
    if (task.submitted) continue;
    const dueMs = new Date(task.dueAt).getTime();
    if (Number.isNaN(dueMs)) continue;
    const hoursLeft = (dueMs - now) / 3600000;
    if (hoursLeft < 0) {
      recs.push({
        id: `overdue-${task.id}`,
        priority: "high",
        category: "deadline",
        title: `Catch up on overdue task: ${task.title}`,
        reason: `${task.courseTitle} deadline passed. Log your completion work as soon as possible.`,
      });
    } else if (hoursLeft <= 72) {
      recs.push({
        id: `due-${task.id}`,
        priority: "high",
        category: "deadline",
        title: `Prioritize ${task.title}`,
        reason: `Due in ${Math.max(1, Math.ceil(hoursLeft))} hour(s) for ${task.courseTitle}.`,
      });
    }
  }

  for (const course of input.courses) {
    if (course.lessonsTotal > 0 && course.lessonsCompleted < course.lessonsTotal) {
      const remaining = course.lessonsTotal - course.lessonsCompleted;
      recs.push({
        id: `lesson-${course.id}`,
        priority: remaining <= 2 ? "medium" : "low",
        category: "lesson",
        title: `Continue ${course.title}`,
        reason: `${remaining} lesson${remaining === 1 ? "" : "s"} remaining to reach 100% completion.`,
        courseId: course.id,
      });
    }
  }

  const order: Record<StudyRecommendation["priority"], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  return recs.sort((a, b) => order[a.priority] - order[b.priority]).slice(0, 6);
}
