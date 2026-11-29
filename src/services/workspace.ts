import { db } from "../lib/supabase";
import type { Activity, Announcement, Bookmark, CalendarEvent, Course, Enrollment, LoadError, Material, Notification, Profile, Progress, Submission, Subject } from "../domain/types";

export interface WorkspaceSnapshot {
  profile: Profile | null;
  profiles: Profile[];
  courses: Course[];
  enrollments: Enrollment[];
  subjects: Subject[];
  materials: Material[];
  bookmarks: Bookmark[];
  announcements: Announcement[];
  events: CalendarEvent[];
  notifications: Notification[];
  activities: Activity[];
  submissions: Submission[];
  progress: Progress[];
  loadErrors: LoadError[];
}

function asError(error: unknown): LoadError {
  if (error && typeof error === "object" && "message" in error) {
    const value = error as { message: string; code?: string };
    return { message: value.message, code: value.code };
  }
  return { message: error instanceof Error ? error.message : "Unknown workspace error" };
}

export async function loadWorkspaceData(userId: string, email?: string): Promise<WorkspaceSnapshot> {
  const results = await Promise.allSettled([
    db.from("lms_profiles").select("*").eq("id", userId).maybeSingle(),
    db.from("lms_courses").select("*, lms_lessons(id,title,content,position,is_preview,duration_minutes)").order("created_at", { ascending: false }),
    db.from("lms_enrollments").select("course_id,created_at").eq("student_id", userId),
    db.from("lms_subjects").select("*").order("position").order("created_at"),
    db.from("lms_materials").select("*").order("created_at", { ascending: false }),
    db.from("lms_bookmarks").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("lms_announcements").select("*").order("created_at", { ascending: false }),
    db.from("lms_calendar_events").select("*").order("starts_at"),
    db.from("lms_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("lms_activities").select("*").order("due_at"),
    db.from("lms_progress").select("lesson_id,completed").eq("student_id", userId)
  ]);

  const errors: LoadError[] = [];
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

  let profile: Profile | null = null;
  const profileResult = results[0];
  let canCreateProfile = false;
  if (profileResult.status === "fulfilled") {
    if (profileResult.value.error) errors.push(asError(profileResult.value.error));
    else {
      profile = (profileResult.value.data ?? null) as Profile | null;
      canCreateProfile = !profile;
    }
  } else errors.push(asError(profileResult.reason));
  if (canCreateProfile) {
    const inserted = await db.from("lms_profiles").insert({ id: userId, full_name: email?.split("@")[0] || "Student" }).select().maybeSingle();
    if (inserted.error) {
      errors.push(asError(inserted.error));
      if (inserted.error.code === "23505") {
        const existing = await db.from("lms_profiles").select("*").eq("id", userId).maybeSingle();
        if (!existing.error) profile = existing.data;
        else errors.push(asError(existing.error));
      }
    } else profile = inserted.data;
  }

  const courses = value<Course[]>(1, []);
  const enrollments = value<Enrollment[]>(2, []);
  const subjects = value<Subject[]>(3, []);
  const materials = value<Material[]>(4, []);
  const bookmarks = value<Bookmark[]>(5, []);
  const announcements = value<Announcement[]>(6, []);
  const events = value<CalendarEvent[]>(7, []);
  const notifications = value<Notification[]>(8, []);
  const activities = value<Activity[]>(9, []);
  const progress = value<Progress[]>(10, []);

  let submissionQuery = db.from("lms_submissions").select("*").order("submitted_at", { ascending: false });
  if (profile?.role !== "instructor" && profile?.role !== "admin") {
    submissionQuery = submissionQuery.eq("student_id", userId);
  }
  const submissionResult = await submissionQuery;
  if (submissionResult.error) errors.push(asError(submissionResult.error));
  const submissions = submissionResult.data || [];

  let profiles: Profile[] = [];
  if (profile?.role === "admin") {
    const result = await db.from("lms_profiles").select("*").order("created_at");
    if (result.error) errors.push(asError(result.error));
    else profiles = result.data || [];
  } else if (profile?.role === "instructor") {
    const studentIds = [...new Set(submissions.map((submission) => submission.student_id))];
    if (studentIds.length) {
      const result = await db.from("lms_profiles").select("*").in("id", studentIds).order("created_at");
      if (result.error) errors.push(asError(result.error));
      else profiles = result.data || [];
    }
  }

  return { profile, profiles, courses, enrollments, subjects, materials, bookmarks, announcements, events, notifications, activities, submissions, progress, loadErrors: errors };
}
