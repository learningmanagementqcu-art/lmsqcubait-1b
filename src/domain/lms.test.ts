import { describe, expect, it } from "vitest";
import { courseProgress, enrolledCourses, mutationErrorMessage, searchItems, submissionFor } from "./lms";
import type { WorkspaceState } from "./types";

function state(): WorkspaceState {
  return {
    user: { id: "student-1" }, profile: { id: "student-1", full_name: "Student One", role: "student", university: null, program: null, year_level: null, semester: null }, profiles: [],
    courses: [
      { id: "course-1", instructor_id: "teacher-1", title: "Database Systems", description: "SQL", category: "Technology", level: "Beginner", university: "QCU", department: null, program: null, year_level: null, semester: null, is_published: true, join_code: "ABCD1234", lms_lessons: [{ id: "lesson-1", course_id: "course-1", title: "Database relations", content: "Primary keys", position: 1, duration_minutes: 20, is_preview: false }, { id: "lesson-2", course_id: "course-1", title: "Joins", content: "Inner joins", position: 2, duration_minutes: 20, is_preview: false }] },
      { id: "course-2", instructor_id: "teacher-2", title: "Hidden Course", description: "Private", category: "General", level: "Beginner", university: null, department: null, program: null, year_level: null, semester: null, is_published: true, join_code: "ZXCV5678", lms_lessons: [{ id: "hidden-lesson", course_id: "course-2", title: "Secret lesson", content: "Private", position: 1, duration_minutes: 10, is_preview: false }] }
    ],
    enrollments: [{ course_id: "course-1" }],
    subjects: [
      { id: "subject-1", course_id: "course-1", created_by: "teacher-1", title: "Database subject", code: null, description: null, year_level: null, semester: null, position: 1, is_personal: false },
      { id: "hidden-subject", course_id: "course-2", created_by: "teacher-2", title: "Secret subject", code: null, description: null, year_level: null, semester: null, position: 1, is_personal: false }
    ],
    materials: [
      { id: "material-1", course_id: "course-1", subject_id: null, uploaded_by: "student-1", title: "Database notes", description: null, material_type: "text", storage_path: null, external_url: null, is_personal: true, content_text: null, created_at: "2026-11-29T00:00:00Z" },
      { id: "hidden-material", course_id: "course-2", subject_id: null, uploaded_by: "teacher-2", title: "Secret material", description: null, material_type: "text", storage_path: null, external_url: null, is_personal: false, content_text: null, created_at: "2026-11-29T00:00:00Z" }
    ], bookmarks: [], announcements: [], events: [], notifications: [],
    activities: [{ id: "activity-1", course_id: "course-1", subject_id: null, created_by: "teacher-1", title: "Database activity", description: "Write a query", due_at: "2026-12-01T00:00:00Z", max_points: 100 }, { id: "hidden-activity", course_id: "course-2", subject_id: null, created_by: "teacher-2", title: "Secret activity", description: null, due_at: "2026-12-01T00:00:00Z", max_points: 100 }],
    submissions: [{ id: "submission-1", activity_id: "activity-1", student_id: "student-1", content: "select 1", status: "submitted", submitted_at: "2026-11-29T00:00:00Z", grade: null, feedback: null, graded_at: null }, { id: "submission-2", activity_id: "activity-1", student_id: "student-2", content: "other", status: "submitted", submitted_at: null, grade: null, feedback: null, graded_at: null }],
    progress: [{ lesson_id: "lesson-1", completed: true }], view: "dashboard", courseTab: "learning", courseSearch: "", courseCategory: "all", subjectCourse: "all", subjectSearch: "", materialCourse: "all", materialType: "all", materialSearch: "", activityFilter: "upcoming", calendarDate: new Date(), selectedCourse: null, selectedLesson: null, authMode: "signin", loading: false, loadErrors: [], searchQuery: "", searchType: "all", searchIndex: 0, searchResults: [], recentSearches: [], sidebarOpen: false
  };
}

describe("LMS domain rules", () => {
  it("only includes enrolled or owned courses", () => {
    expect(enrolledCourses(state()).map((course) => course.id)).toEqual(["course-1"]);
  });

  it("calculates lesson completion from visible course lessons", () => {
    expect(courseProgress(state(), "course-1")).toBe(50);
  });

  it("returns only the signed-in student's submission", () => {
    expect(submissionFor(state(), "activity-1")?.id).toBe("submission-1");
  });

  it("searches only workspace-visible records", () => {
    const current = state();
    expect(searchItems(current, "Database").map((item) => item.id)).toContain("course-1");
    expect(searchItems(current, "Hidden").map((item) => item.id)).not.toContain("course-2");
    expect(searchItems(current, "Relations").map((item) => item.id)).toContain("lesson-1");
    expect(searchItems(current, "Secret").map((item) => item.id)).toEqual([]);
  });

  it("keeps keyboard search order aligned with rendered groups", () => {
    expect(searchItems(state(), "Database").map((item) => item.type)).toEqual(["course", "lesson", "subject", "material", "activity"]);
  });

  it("accepts mutations only when a row was returned", () => {
    expect(mutationErrorMessage(null, [{ id: "course-1" }], "Update denied")).toBeNull();
    expect(mutationErrorMessage(null, [], "Update denied")).toBe("Update denied");
    expect(mutationErrorMessage(null, null, "Update denied")).toBe("Update denied");
  });

  it("reports database errors instead of treating mutations as successful", () => {
    expect(mutationErrorMessage({ message: "permission denied" }, [], "Update denied")).toBe("permission denied");
    expect(mutationErrorMessage({ message: "No rows returned", code: "PGRST116" }, null, "Update denied")).toBe("Update denied");
  });
});
