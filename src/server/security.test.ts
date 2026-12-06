import fs from "node:fs";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createApiApp } from "./app";
import { AuthRateLimiter, buildStudyRecommendations } from "./security";

const STUDENT_A_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_B_ID = "22222222-2222-4222-8222-222222222222";
const COURSE_1_ID = "33333333-3333-4333-8333-333333333333";
const COURSE_UNENROLLED_ID = "44444444-4444-4444-8444-444444444444";
const LESSON_1_ID = "55555555-5555-4555-8555-555555555555";
const ASSESSMENT_1_ID = "66666666-6666-4666-8666-666666666666";
const QUESTION_1_ID = "77777777-7777-4777-8777-777777777777";

function makeFakeScopedClient(studentId: string) {
  const enrolledByStudent = new Map<string, Set<string>>([
    [STUDENT_A_ID, new Set([COURSE_1_ID])],
    [STUDENT_B_ID, new Set()],
  ]);
  const insertedReports: Array<Record<string, unknown>> = [];

  const client = {
    rpc: async (fn: string, params: Record<string, unknown> = {}) => {
      if (fn === "lms_enroll_in_course") {
        const courseId = String(params.p_course_id || "");
        if (courseId !== COURSE_1_ID && courseId !== COURSE_UNENROLLED_ID) {
          return { data: null, error: { message: "Course not found" } };
        }
        const set = enrolledByStudent.get(studentId) || new Set<string>();
        set.add(courseId);
        enrolledByStudent.set(studentId, set);
        return { data: courseId, error: null };
      }
      if (fn === "lms_set_lesson_progress") {
        const enrolled = enrolledByStudent.get(studentId);
        if (!enrolled?.has(COURSE_1_ID)) {
          return { data: null, error: { message: "Not enrolled in this lesson's course" } };
        }
        return {
          data: {
            lesson_id: params.p_lesson_id,
            student_id: studentId,
            completed: Boolean(params.p_completed),
            verified: Boolean(params.p_completed),
          },
          error: null,
        };
      }
      if (fn === "lms_submit_assessment_attempt") {
        const enrolled = enrolledByStudent.get(studentId);
        if (!enrolled?.has(COURSE_1_ID)) {
          return {
            data: null,
            error: { message: "You must enroll in this subject before taking its assessment" },
          };
        }
        const answers = (params.p_answers || {}) as Record<string, string>;
        const correct = answers[QUESTION_1_ID] === "Correct Option";
        return {
          data: {
            attempt_id: "88888888-8888-4888-8888-888888888888",
            assessment_id: params.p_assessment_id,
            course_id: COURSE_1_ID,
            score: correct ? 1 : 0,
            max_score: 1,
            percentage: correct ? 100 : 0,
            passed: correct,
            passing_score: 70,
            server_verified: true,
            question_results: [
              {
                question_id: QUESTION_1_ID,
                submitted: answers[QUESTION_1_ID] || null,
                is_correct: correct,
                points_earned: correct ? 1 : 0,
                points_possible: 1,
                explanation: correct
                  ? "Verified explanation."
                  : "Review the corresponding lesson notes and try again.",
              },
            ],
          },
          error: null,
        };
      }
      if (fn === "lms_issue_verified_certificate") {
        return {
          data: null,
          error: { message: "Complete all verified lessons (0 of 2 done) before claiming a certificate" },
        };
      }
      if (fn === "lms_sync_due_reminders") {
        return { data: 2, error: null };
      }
      return { data: null, error: { message: "Unknown RPC" } };
    },
    from: (table: string) => ({
      insert: (payload: Record<string, unknown>) => ({
        select: () => ({
          maybeSingle: async () => {
            if (table === "lms_content_reports") {
              insertedReports.push(payload);
              return {
                data: {
                  id: "99999999-9999-4999-8999-999999999999",
                  status: "open",
                  created_at: "2026-12-05T00:00:00Z",
                  reporter_id: payload.reporter_id,
                },
                error: null,
              };
            }
            return { data: null, error: { message: "Forbidden" } };
          },
        }),
      }),
    }),
    _reports: insertedReports,
  };

  return client as unknown as SupabaseClient & { _reports: Array<Record<string, unknown>> };
}

describe("Backend Security Audit Verification (HTTP Routes & SQL Migration)", () => {
  let server: Server;
  let baseUrl = "";
  const clients = new Map<string, ReturnType<typeof makeFakeScopedClient>>();

  beforeAll(async () => {
    const app = createApiApp({
      rateLimiter: new AuthRateLimiter(),
      verifyToken: async (token) => {
        if (token === "token-student-a") {
          return {
            user: { id: STUDENT_A_ID, email: "a@qcu.edu.ph", role: "student" },
          };
        }
        if (token === "token-student-b") {
          return {
            user: { id: STUDENT_B_ID, email: "b@qcu.edu.ph", role: "student" },
          };
        }
        return { user: null, error: "Invalid session token" };
      },
      createScopedClient: (token) => {
        const id = token === "token-student-a" ? STUDENT_A_ID : STUDENT_B_ID;
        if (!clients.has(id)) {
          clients.set(id, makeFakeScopedClient(id));
        }
        return clients.get(id)!;
      },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("rejects unauthenticated requests to protected API endpoints with 401 and sets safe headers", async () => {
    const routes: Array<[string, string, unknown?]> = [
      ["GET", "/api/me/session"],
      ["POST", `/api/courses/${COURSE_1_ID}/enroll`],
      ["POST", `/api/lessons/${LESSON_1_ID}/progress`, { completed: true }],
      ["POST", `/api/assessments/${ASSESSMENT_1_ID}/submit`, { answers: {} }],
      ["POST", `/api/courses/${COURSE_1_ID}/certificate`],
      ["POST", "/api/reminders/sync"],
      ["POST", "/api/materials/report", {}],
      ["POST", "/api/recommendations", { courses: [], upcomingDeadlines: [] }],
    ];

    for (const [method, endpoint, body] of routes) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("x-frame-options")).toBeNull();
    }
  });

  it("locks verified session identity strictly to student role regardless of client claims", async () => {
    const res = await fetch(`${baseUrl}/api/me/session`, {
      headers: { Authorization: "Bearer token-student-a" },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { student: { id: string; role: string } };
    expect(json.student.id).toBe(STUDENT_A_ID);
    expect(json.student.role).toBe("student");
  });

  it("rejects client tampering and role escalation payloads with HTTP 400", async () => {
    const tamperingPayloads = [
      { role: "admin", email: "a@qcu.edu.ph" },
      { score: 100, answers: {} },
      { grade: 100 },
      { passed: true, answers: {} },
      { verified: true },
      { student_id: STUDENT_B_ID, answers: {} },
    ];

    for (const payload of tamperingPayloads) {
      const res = await fetch(`${baseUrl}/api/assessments/${ASSESSMENT_1_ID}/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-student-a",
        },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
    }
  });

  it("blocks Student B (unenrolled) from taking assessments and grades Student A server-side without leaking answer keys", async () => {
    const blockedRes = await fetch(`${baseUrl}/api/assessments/${ASSESSMENT_1_ID}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-student-b",
      },
      body: JSON.stringify({
        answers: { [QUESTION_1_ID]: "Correct Option" },
      }),
    });
    expect(blockedRes.status).toBe(403);

    const wrongRes = await fetch(`${baseUrl}/api/assessments/${ASSESSMENT_1_ID}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-student-a",
      },
      body: JSON.stringify({
        answers: { [QUESTION_1_ID]: "Wrong Guess" },
      }),
    });
    expect(wrongRes.status).toBe(200);
    const wrongText = await wrongRes.text();
    expect(wrongText).not.toContain("Correct Option");
    const wrongJson = JSON.parse(wrongText) as { result: { passed: boolean; percentage: number } };
    expect(wrongJson.result.passed).toBe(false);
    expect(wrongJson.result.percentage).toBe(0);

    const passRes = await fetch(`${baseUrl}/api/assessments/${ASSESSMENT_1_ID}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-student-a",
      },
      body: JSON.stringify({
        answers: { [QUESTION_1_ID]: "Correct Option" },
      }),
    });
    expect(passRes.status).toBe(200);
    const passJson = (await passRes.json()) as {
      result: { passed: boolean; percentage: number; server_verified: boolean };
    };
    expect(passJson.result.passed).toBe(true);
    expect(passJson.result.percentage).toBe(100);
    expect(passJson.result.server_verified).toBe(true);
  });

  it("validates UUID params and prevents reporter spoofing on material issue reports", async () => {
    const badUuid = await fetch(`${baseUrl}/api/courses/not-a-uuid/enroll`, {
      method: "POST",
      headers: { Authorization: "Bearer token-student-a" },
    });
    expect(badUuid.status).toBe(400);

    const reportRes = await fetch(`${baseUrl}/api/materials/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-student-a",
      },
      body: JSON.stringify({
        courseId: COURSE_1_ID,
        issueCategory: "incorrect_material",
        description: "Formula typo in module 2 page 4 needs update.",
      }),
    });
    expect(reportRes.status).toBe(201);
    const clientA = clients.get(STUDENT_A_ID)!;
    expect(clientA._reports[0]?.reporter_id).toBe(STUDENT_A_ID);
  });

  it("enforces login/forgot-password rate limits and protects limiter reset with JWT", async () => {
    const unauthReset = await fetch(`${baseUrl}/api/auth/gate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "signin", email: "brute@qcu.edu.ph", phase: "reset" }),
    });
    expect(unauthReset.status).toBe(401);

    for (let i = 0; i < 5; i += 1) {
      const attempt = await fetch(`${baseUrl}/api/auth/gate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "signin", email: "brute@qcu.edu.ph" }),
      });
      expect(attempt.status).toBe(200);
    }

    const blocked = await fetch(`${baseUrl}/api/auth/gate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "signin", email: "brute@qcu.edu.ph" }),
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();

    const forgotStatuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/gate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "forgot", email: "resetspam@qcu.edu.ph" }),
      });
      forgotStatuses.push(res.status);
    }
    expect(forgotStatuses).toEqual([200, 200, 200, 429]);
  });

  it("generates read-only study recommendations without altering source inputs", async () => {
    const input = {
      courses: [
        {
          id: COURSE_1_ID,
          title: "IAS 1",
          lessonsTotal: 4,
          lessonsCompleted: 4,
          assessmentsPassed: 0,
          assessmentsTotal: 1,
        },
      ],
      upcomingDeadlines: [
        {
          id: "act-1",
          title: "Threat Lab",
          courseTitle: "IAS 1",
          dueAt: new Date(Date.now() + 12 * 3600000).toISOString(),
          submitted: false,
        },
      ],
    };
    const snapshot = JSON.stringify(input);
    const recs = buildStudyRecommendations(input);
    expect(recs.some((r) => r.category === "assessment" && r.priority === "high")).toBe(true);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("enforces database RLS, answer-key denial, role lock, and storage confinement in hardening SQL migration", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20261205020000_lms_security_audit_hardening.sql",
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toContain("create policy lms_assessment_answer_keys_deny_all on public.lms_assessment_answer_keys");
    expect(sql).toContain("using (false)");
    expect(sql).toContain("Role escalation is prohibited: accounts are student-only");
    expect(sql).toContain("new.role := 'student'");
    expect(sql).toContain("create trigger trg_lms_attempts_immutable");
    expect(sql).toContain("create trigger trg_lms_certificates_immutable");
    expect(sql).toContain("revoke update on public.lms_submissions from authenticated");
    expect(sql).toContain("lms_notifications_user_dedupe_uidx");
    expect(sql).toContain("(storage.foldername(name))[3] = 'personal'");
    expect(sql).toContain("name !~ '(\\.\\.|//|\\\\)'");
    expect(sql).not.toMatch(/drop\s+table\s+(if\s+exists\s+)?public\.lms_courses/i);
  });
});
