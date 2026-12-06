import { db } from "../lib/supabase";
import type {
  Activity,
  ActivityLog,
  Announcement,
  Assessment,
  AssessmentAttempt,
  AssessmentQuestion,
  Bookmark,
  CalendarEvent,
  CatalogCourse,
  Certificate,
  ContentReport,
  Course,
  Enrollment,
  LoadError,
  Material,
  Notification,
  Profile,
  Progress,
  Submission,
  Subject,
  User,
} from "../domain/types";

export interface WorkspaceSnapshot {
  profile: Profile | null;
  courses: Course[];
  enrollments: Enrollment[];
  subjects: Subject[];
  materials: Material[];
  assessments: Assessment[];
  assessmentQuestions: AssessmentQuestion[];
  assessmentAttempts: AssessmentAttempt[];
  certificates: Certificate[];
  contentReports: ContentReport[];
  bookmarks: Bookmark[];
  announcements: Announcement[];
  events: CalendarEvent[];
  notifications: Notification[];
  activities: Activity[];
  submissions: Submission[];
  progress: Progress[];
  activityLogs: ActivityLog[];
  loadErrors: LoadError[];
}

function asError(error: unknown): LoadError {
  if (error && typeof error === "object" && "message" in error) {
    const value = error as { message: string; code?: string };
    return { message: value.message, code: value.code };
  }
  return {
    message: error instanceof Error ? error.message : "Unknown workspace error",
  };
}

function isMissingRelation(error?: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.message?.includes("does not exist") === true ||
    error.message?.includes("schema cache") === true
  );
}

export async function fetchAvailableCatalogCourses(): Promise<CatalogCourse[]> {
  const { data, error } = await db.rpc("lms_list_available_courses");
  if (error) {
    if (isMissingRelation(error) || error.message?.includes("lms_list_available_courses")) {
      return [];
    }
    throw error;
  }
  return Array.isArray(data) ? (data as CatalogCourse[]) : [];
}

export async function loadWorkspaceData(
  user: User,
): Promise<WorkspaceSnapshot> {
  const userId = user.id;
  const errors: LoadError[] = [];

  // 1. Load or bootstrap the student's profile row (role is ALWAYS forced to 'student')
  const profileResult = await db
    .from("lms_profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  let profile: Profile | null = null;
  if (profileResult.error) {
    errors.push(asError(profileResult.error));
  } else if (profileResult.data) {
    profile = profileResult.data as Profile;
  } else {
    const meta = (user.user_metadata || {}) as Record<string, string | undefined>;
    const inserted = await db
      .from("lms_profiles")
      .insert({
        id: userId,
        role: "student",
        full_name: meta.full_name?.trim() || null,
        university: meta.university?.trim() || "Quezon City University",
        program: meta.program?.trim() || null,
        year_level: meta.year_level || null,
        semester: meta.semester || null,
      })
      .select()
      .maybeSingle();

    if (inserted.error) {
      if (inserted.error.code === "23505") {
        const existing = await db
          .from("lms_profiles")
          .select("*")
          .eq("id", userId)
          .maybeSingle();
        if (!existing.error) profile = existing.data as Profile | null;
        else errors.push(asError(existing.error));
      } else {
        errors.push(asError(inserted.error));
      }
    } else {
      profile = inserted.data as Profile | null;
    }
  }

  // 2. Load student-owned and enrolled workspace records in parallel
  const results = await Promise.allSettled([
    db
      .from("lms_courses")
      .select("*, lms_lessons(id,course_id,title,content,position,is_preview,duration_minutes)")
      .order("created_at", { ascending: false }),
    db
      .from("lms_enrollments")
      .select("course_id,student_id,created_at")
      .eq("student_id", userId),
    db.from("lms_subjects").select("*").order("position").order("created_at"),
    db.from("lms_materials").select("*").order("created_at", { ascending: false }),
    db
      .from("lms_bookmarks")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    db
      .from("lms_announcements")
      .select("*, courses:lms_courses(title)")
      .order("created_at", { ascending: false }),
    db.from("lms_calendar_events").select("*").order("starts_at"),
    db
      .from("lms_notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    db.from("lms_activities").select("*").order("due_at"),
    db
      .from("lms_progress")
      .select("lesson_id,student_id,completed,completed_at")
      .eq("student_id", userId),
    db
      .from("lms_submissions")
      .select("*")
      .eq("student_id", userId)
      .order("submitted_at", { ascending: false }),
  ]);

  const value = <T>(index: number, fallback: T): T => {
    const result = results[index];
    if (result.status === "rejected") {
      errors.push(asError(result.reason));
      return fallback;
    }
    if (result.value.error) {
      errors.push(asError(result.value.error));
      return fallback;
    }
    return (result.value.data ?? fallback) as T;
  };

  const rawCourses = value<Course[]>(0, []);
  const enrollments = value<Enrollment[]>(1, []);
  const enrolledIds = new Set(
    enrollments
      .filter((e) => !e.student_id || e.student_id === userId)
      .map((e) => e.course_id),
  );

  // Strict student isolation: ONLY show Subjects created by this student OR explicitly enrolled.
  // Never automatically show the 3 preconfigured courses on signup/login.
  const courses = rawCourses.filter(
    (course) => course.instructor_id === userId || enrolledIds.has(course.id),
  );

  const accessibleIds = new Set(courses.map((c) => c.id));

  const subjects = value<Subject[]>(2, []).filter((s) =>
    accessibleIds.has(s.course_id),
  );
  const materials = value<Material[]>(3, []).filter((m) =>
    accessibleIds.has(m.course_id),
  );
  const bookmarks = value<Bookmark[]>(4, []);
  const announcements = value<Announcement[]>(5, []).filter((a) =>
    accessibleIds.has(a.course_id),
  );
  const events = value<CalendarEvent[]>(6, []).filter(
    (ev) => !ev.course_id || accessibleIds.has(ev.course_id),
  );
  const notifications = value<Notification[]>(7, []);
  const activities = value<Activity[]>(8, []).filter((act) =>
    accessibleIds.has(act.course_id),
  );
  const progress = value<Progress[]>(9, []);
  const submissions = value<Submission[]>(10, []);

  // 3. Load optional hardened tables gracefully (assessments, attempts, certificates, reports, activityLogs)
  // Note: Answer keys live in lms_assessment_answer_keys which is strictly isolated from client SELECT.
  const optionalResults = await Promise.allSettled([
    db
      .from("lms_assessments")
      .select("id,course_id,lesson_id,title,description,passing_score,time_limit_minutes,version,is_published,created_at")
      .order("created_at", { ascending: true }),
    db
      .from("lms_assessment_questions")
      .select("id,assessment_id,prompt,question_type,options,points,position,version")
      .order("position", { ascending: true }),
    db
      .from("lms_assessment_attempts")
      .select("*")
      .eq("student_id", userId)
      .order("created_at", { ascending: false }),
    db
      .from("lms_certificates")
      .select("*")
      .eq("student_id", userId)
      .order("issued_at", { ascending: false }),
    db
      .from("lms_content_reports")
      .select("*")
      .eq("reporter_id", userId)
      .order("created_at", { ascending: false }),
    db
      .from("lms_activity_logs")
      .select("*")
      .eq("actor_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const optionalValue = <T>(index: number, fallback: T): T => {
    const result = optionalResults[index];
    if (result.status === "rejected") return fallback;
    if (result.value.error) {
      if (!isMissingRelation(result.value.error)) {
        errors.push(asError(result.value.error));
      }
      return fallback;
    }
    return (result.value.data ?? fallback) as T;
  };

  const assessments = optionalValue<Assessment[]>(0, []).filter((a) =>
    accessibleIds.has(a.course_id),
  );
  const accessibleAssessmentIds = new Set(assessments.map((a) => a.id));
  const assessmentQuestions = optionalValue<AssessmentQuestion[]>(1, []).filter((q) =>
    accessibleAssessmentIds.has(q.assessment_id),
  );
  const assessmentAttempts = optionalValue<AssessmentAttempt[]>(2, []);
  const certificates = optionalValue<Certificate[]>(3, []);
  const contentReports = optionalValue<ContentReport[]>(4, []);
  const activityLogs = optionalValue<ActivityLog[]>(5, []);

  return {
    profile,
    courses,
    enrollments,
    subjects,
    materials,
    assessments,
    assessmentQuestions,
    assessmentAttempts,
    certificates,
    contentReports,
    bookmarks,
    announcements,
    events,
    notifications,
    activities,
    submissions,
    progress,
    activityLogs,
    loadErrors: errors,
  };
}
