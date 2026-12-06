import { db } from "../lib/supabase";
import type {
  AssessmentAttempt,
  AssessmentQuestionFeedback,
  Certificate,
  ContentIssueCategory,
  ContentReport,
  Progress,
  SearchItem,
  SearchType,
} from "../domain/types";
import type { AuthGateAction, StudyRecommendation, StudyRecommendationInput } from "../server/security";

async function currentToken(): Promise<string | null> {
  try {
    const { data } = await db.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

export async function checkAuthRateLimit(
  action: AuthGateAction,
  email?: string,
  phase: "attempt" | "reset" = "attempt",
): Promise<{ allowed: boolean; retryAfterSeconds?: number; error?: string }> {
  try {
    const token = phase === "reset" ? await currentToken() : null;
    const response = await fetch("/api/auth/gate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, email: email || "", phase }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      allowed?: boolean;
      retryAfterSeconds?: number;
      error?: string;
    };
    if (response.status === 429) {
      return {
        allowed: false,
        retryAfterSeconds: body.retryAfterSeconds || 60,
        error:
          body.error ||
          "Too many attempts. Please wait a moment before trying again.",
      };
    }
    return { allowed: body.allowed !== false };
  } catch {
    // Allow Supabase edge auth checks if Express API middleware is unreachable in static mode
    return { allowed: true };
  }
}

export async function enrollViaBackend(courseId: string): Promise<string> {
  const token = await currentToken();
  if (token) {
    const response = await fetch(`/api/courses/${encodeURIComponent(courseId)}/enroll`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    if (response.ok) {
      const data = (await response.json()) as { enrolledCourseId: string };
      return data.enrolledCourseId;
    }
    if (response.status === 403 || response.status === 400) {
      const err = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || "Unable to enroll in this course.");
    }
  }
  const { data, error } = await db.rpc("lms_enroll_in_course", {
    p_course_id: courseId,
  });
  if (error) throw error;
  return String(data);
}

export async function setLessonProgressViaBackend(
  lessonId: string,
  completed: boolean,
): Promise<Progress | null> {
  const token = await currentToken();
  if (token) {
    try {
      const response = await fetch(
        `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ completed }),
        },
      );
      if (response.ok) {
        const body = (await response.json()) as { progress: Progress };
        return body.progress;
      }
      if (response.status === 400 || response.status === 403) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Could not update lesson progress.");
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("not authorized")) {
        throw err;
      }
    }
  }

  const rpcRes = await db.rpc("lms_set_lesson_progress", {
    p_lesson_id: lessonId,
    p_completed: completed,
  });
  if (!rpcRes.error && rpcRes.data) {
    return rpcRes.data as Progress;
  }
  return null;
}

export interface AssessmentSubmitResponse {
  attempt_id: string;
  assessment_id: string;
  course_id: string;
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
  passing_score: number;
  server_verified: boolean;
  question_results: AssessmentQuestionFeedback[];
}

export async function submitAssessmentViaBackend(
  assessmentId: string,
  answers: Record<string, string>,
): Promise<AssessmentSubmitResponse> {
  const token = await currentToken();
  if (token) {
    const response = await fetch(
      `/api/assessments/${encodeURIComponent(assessmentId)}/submit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ answers }),
      },
    );
    if (response.ok) {
      const body = (await response.json()) as { result: AssessmentSubmitResponse };
      return body.result;
    }
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    if (response.status >= 400 && response.status < 500 && err.error) {
      throw new Error(err.error);
    }
  }

  const { data, error } = await db.rpc("lms_submit_assessment_attempt", {
    p_assessment_id: assessmentId,
    p_answers: answers,
  });
  if (error) throw error;
  return data as AssessmentSubmitResponse;
}

export async function claimCertificateViaBackend(
  courseId: string,
): Promise<Certificate> {
  const token = await currentToken();
  if (token) {
    const response = await fetch(
      `/api/courses/${encodeURIComponent(courseId)}/certificate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (response.ok) {
      const body = (await response.json()) as { certificate: Certificate };
      return body.certificate;
    }
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    if (response.status >= 400 && response.status < 500 && err.error) {
      throw new Error(err.error);
    }
  }

  const { data, error } = await db.rpc("lms_issue_verified_certificate", {
    p_course_id: courseId,
  });
  if (error) throw error;
  return data as Certificate;
}

export async function syncRemindersViaBackend(): Promise<number> {
  const token = await currentToken();
  if (token) {
    try {
      const response = await fetch("/api/reminders/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        const body = (await response.json()) as { created?: number };
        return Number(body.created || 0);
      }
    } catch {
      // Fallback cleanly to direct RPC
    }
  }
  const { data, error } = await db.rpc("lms_sync_due_reminders");
  if (error) return 0;
  return Number(data || 0);
}

export async function submitContentReportViaBackend(input: {
  reporterId: string;
  courseId: string;
  materialId?: string | null;
  lessonId?: string | null;
  assessmentId?: string | null;
  issueCategory: ContentIssueCategory;
  description: string;
}): Promise<Partial<ContentReport>> {
  const token = await currentToken();
  if (token) {
    const response = await fetch("/api/materials/report", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        courseId: input.courseId,
        materialId: input.materialId || null,
        lessonId: input.lessonId || null,
        assessmentId: input.assessmentId || null,
        issueCategory: input.issueCategory,
        description: input.description,
      }),
    });
    if (response.ok) {
      const body = (await response.json()) as { report: Partial<ContentReport> };
      return body.report;
    }
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    if (response.status >= 400 && response.status < 500 && err.error) {
      throw new Error(err.error);
    }
  }

  const { data, error } = await db
    .from("lms_content_reports")
    .insert({
      reporter_id: input.reporterId,
      course_id: input.courseId,
      material_id: input.materialId || null,
      lesson_id: input.lessonId || null,
      assessment_id: input.assessmentId || null,
      issue_category: input.issueCategory,
      description: input.description.trim(),
    })
    .select("id, status, created_at")
    .maybeSingle();

  if (error || !data) {
    throw new Error(error?.message || "Could not submit content issue report.");
  }
  return data as Partial<ContentReport>;
}

export async function fetchRecommendationsViaBackend(
  input: StudyRecommendationInput,
): Promise<StudyRecommendation[]> {
  const token = await currentToken();
  if (!token) return [];
  try {
    const response = await fetch("/api/recommendations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      recommendations?: StudyRecommendation[];
    };
    return Array.isArray(body.recommendations) ? body.recommendations : [];
  } catch {
    return [];
  }
}

export async function searchWorkspaceViaBackend(
  query: string,
  type: SearchType = "all",
): Promise<SearchItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { data, error } = await db.rpc("lms_search_workspace", {
    p_query: trimmed,
    p_type: type,
  });
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    type: row.item_type as SearchItem["type"],
    id: String(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle || ""),
    action: row.action as SearchItem["action"],
    courseId: row.course_id ? String(row.course_id) : undefined,
    iconName: String(row.icon_name || "file"),
  }));
}

export type { AssessmentAttempt, StudyRecommendation };
