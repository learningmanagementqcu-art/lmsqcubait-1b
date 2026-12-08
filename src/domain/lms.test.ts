import { describe, expect, it } from "vitest";
import {
  buildLearningTimeline,
  buildRecommendationInput,
  canAccessSubject,
  canManageSubject,
  completedLessonCount,
  filteredMySubjects,
  formatSubjectLabel,
  isSubjectOwner,
  mySubjects,
  needsStudentOnboarding,
  overdueActivities,
  pendingActivities,
  searchItems,
  subjectProgress,
  submissionFor,
  upcomingActivities,
} from "./lms";
import { validateUploadFile } from "../services/materials";
import type { WorkspaceState } from "./types";

function makeBaseState(overrides: Partial<WorkspaceState> = {}): WorkspaceState {
  const sampleSubjects = [
    {
      id: "subject-1",
      instructor_id: "user-student",
      title: "Information Assurance and Security 1",
      description: "Core security architecture",
      category: "Major Subject",
      level: "3 Units",
      university: "Quezon City University",
      department: "IT 301",
      program: "BS Information Technology",
      year_level: "3rd Year",
      semester: "First Semester",
      is_published: true,
      created_at: "2026-10-01T00:00:00Z",
      lms_lessons: [
        {
          id: "lesson-1",
          course_id: "subject-1",
          title: "CIA Triad",
          content: "Confidentiality, integrity, and availability",
          position: 1,
          duration_minutes: 20,
          is_preview: false,
        },
        {
          id: "lesson-2",
          course_id: "subject-1",
          title: "Threat Modeling",
          content: "STRIDE and attack trees",
          position: 2,
          duration_minutes: 30,
          is_preview: false,
        },
      ],
    },
    {
      id: "subject-2",
      instructor_id: "other-student",
      title: "Capstone Project 1",
      description: "Research and system proposal",
      category: "Capstone / Thesis",
      level: "3 Units",
      university: "Quezon City University",
      department: "CAP 401",
      program: "BS Information Technology",
      year_level: "4th Year",
      semester: "First Semester",
      is_published: true,
      created_at: "2026-10-02T00:00:00Z",
      lms_lessons: [],
    },
    {
      id: "subject-3",
      instructor_id: "other-student",
      title: "Web Systems and Technologies",
      description: "Full-stack engineering",
      category: "Major Subject",
      level: "3 Units",
      university: "Quezon City University",
      department: "WEB 302",
      program: "BS Information Technology",
      year_level: "3rd Year",
      semester: "Second Semester",
      is_published: true,
      created_at: "2026-10-03T00:00:00Z",
      lms_lessons: [],
    },
  ];

  return {
    user: { id: "user-student", email: "student@qcu.edu.ph" },
    profile: {
      id: "user-student",
      email: "student@qcu.edu.ph",
      full_name: "Ana Santos",
      role: "student",
      university: "Quezon City University",
      program: "BS Information Technology",
      year_level: "3rd Year",
      semester: "First Semester",
    },
    courses: sampleSubjects,
    enrollments: [],
    subjects: [],
    materials: [],
    contentReports: [],
    bookmarks: [],
    announcements: [],
    events: [],
    notifications: [],
    activities: [],
    submissions: [],
    progress: [],
    activityLogs: [],
    recentLessons: [],
    view: "dashboard",
    subjectSearch: "",
    subjectCategory: "all",
    materialCourse: "all",
    materialType: "all",
    materialSearch: "",
    activityFilter: "upcoming",
    calendarDate: new Date("2026-12-05T00:00:00Z"),
    selectedCourse: null,
    selectedLesson: null,
    authMode: "signin",
    loading: false,
    loadErrors: [],
    searchQuery: "",
    searchType: "all",
    searchIndex: 0,
    searchResults: [],
    recentSearches: [],
    sidebarOpen: false,
    ...overrides,
  };
}

describe("EduVance Student Onboarding Detection", () => {
  it("requires onboarding when profile is missing, name is too short, or course/year are empty", () => {
    expect(needsStudentOnboarding(null, "student@qcu.edu.ph")).toBe(true);
    expect(
      needsStudentOnboarding(
        {
          id: "u1",
          full_name: "A",
          role: "student",
          university: "Quezon City University",
          program: "BS Information Technology",
          year_level: "3rd Year",
          semester: "First Semester",
        },
        "student@qcu.edu.ph",
      ),
    ).toBe(true);
    expect(
      needsStudentOnboarding(
        {
          id: "u1",
          full_name: "Ana Santos",
          role: "student",
          university: "Quezon City University",
          program: "",
          year_level: "3rd Year",
          semester: "First Semester",
        },
        "student@qcu.edu.ph",
      ),
    ).toBe(true);
    expect(
      needsStudentOnboarding(
        {
          id: "u1",
          full_name: "Ana Santos",
          role: "student",
          university: "Quezon City University",
          program: "BS Information Technology",
          year_level: "",
          semester: "First Semester",
        },
        "student@qcu.edu.ph",
      ),
    ).toBe(true);
  });

  it("skips onboarding once full name, degree course, and year level are complete even if name matches email local part", () => {
    const state = makeBaseState();
    expect(needsStudentOnboarding(state.profile, state.user?.email)).toBe(false);
    expect(
      needsStudentOnboarding(
        {
          id: "u1",
          full_name: "student",
          role: "student",
          university: "Quezon City University",
          program: "BS Information Technology",
          year_level: "3rd Year",
          semester: "First Semester",
        },
        "student@qcu.edu.ph",
      ),
    ).toBe(false);
  });
});

describe("Student-Owned Subject Visibility & Management", () => {
  it("shows 0 subjects when unrelated courses exist and student has neither created nor enrolled in any", () => {
    const base = makeBaseState();
    const state = makeBaseState({
      courses: base.courses.filter((c) => c.instructor_id !== "user-student"),
      enrollments: [],
    });
    expect(mySubjects(state)).toHaveLength(0);
    expect(filteredMySubjects(state)).toHaveLength(0);
    expect(canAccessSubject(state, "subject-2")).toBe(false);
    expect(canAccessSubject(state, "subject-3")).toBe(false);
  });

  it("lets students manage subjects they created and deduplicates enrolled + owned records", () => {
    const state = makeBaseState({
      enrollments: [
        { course_id: "subject-1", student_id: "user-student" },
        { course_id: "subject-1", student_id: "user-student" },
        { course_id: "subject-3", student_id: "another-student" },
      ],
    });
    const list = mySubjects(state);
    expect(list.map((s) => s.id)).toEqual(["subject-1"]);
    expect(isSubjectOwner(state, "subject-1")).toBe(true);
    expect(canManageSubject(state, "subject-1")).toBe(true);
    expect(canManageSubject(state, "subject-2")).toBe(false);
  });

  it("scopes search results strictly to the student's accessible subjects and lessons", () => {
    const state = makeBaseState();
    expect(searchItems(state, "Capstone")).toHaveLength(0);
    const matched = searchItems(state, "Threat");
    expect(matched).toHaveLength(1);
    expect(matched[0]?.type).toBe("lesson");
    expect(matched[0]?.action).toBe("open-lesson");
    expect(matched[0]?.title).toBe("Threat Modeling");
  });

  it("formats subject labels with subject code and preserves subject name on document-content search matches", () => {
    const state = makeBaseState({
      materials: [
        {
          id: "mat-1",
          course_id: "subject-1",
          subject_id: null,
          uploaded_by: "user-student",
          title: "Week 1 CIA Reviewer",
          description: "Key terms",
          material_type: "pdf",
          storage_path: "subject-1/user-student/personal/reviewer.pdf",
          external_url: null,
          content_text: "Availability ensures authorized users get reliable access.",
          is_personal: true,
          created_at: "2026-10-05T00:00:00Z",
        },
      ],
    });
    expect(formatSubjectLabel(state.courses[0])).toBe(
      "IT 301 — Information Assurance and Security 1",
    );
    const matMatch = searchItems(state, "authorized users");
    expect(matMatch).toHaveLength(1);
    expect(matMatch[0]?.type).toBe("material");
    expect(matMatch[0]?.subtitle).toBe(
      "Information Assurance and Security 1 · Match found in document content",
    );
  });
});

describe("Subject Lesson Progress, Assignments & Timeline", () => {
  it("computes lesson completion and subject progress percentage accurately", () => {
    const state = makeBaseState({
      progress: [
        {
          lesson_id: "lesson-1",
          completed: true,
          student_id: "user-student",
          completed_at: "2026-12-04T10:00:00Z",
        },
      ],
    });
    expect(completedLessonCount(state, "subject-1")).toBe(1);
    expect(subjectProgress(state, "subject-1")).toBe(50);
  });

  it("filters upcoming assignments to student subjects and builds timeline items", () => {
    const future = new Date(Date.now() + 86400000 * 3).toISOString();
    const state = makeBaseState({
      activities: [
        {
          id: "act-1",
          course_id: "subject-1",
          subject_id: null,
          created_by: "user-student",
          title: "Lab 1",
          description: "Complete checklist",
          due_at: future,
          max_points: 100,
        },
        {
          id: "act-2",
          course_id: "subject-3",
          subject_id: null,
          created_by: "other-student",
          title: "Other Student Lab",
          description: "Should not appear",
          due_at: future,
          max_points: 100,
        },
      ],
      submissions: [
        {
          id: "sub-1",
          activity_id: "act-1",
          student_id: "user-student",
          content: "Submitted answer",
          status: "graded",
          submitted_at: "2026-12-04T12:00:00Z",
          grade: 96,
          feedback: null,
          graded_at: "2026-12-04T13:00:00Z",
        },
      ],
    });

    const upcoming = upcomingActivities(state);
    expect(upcoming.map((a) => a.id)).toEqual(["act-1"]);
    expect(submissionFor(state, "act-1")?.grade).toBe(96);
    expect(buildLearningTimeline(state).length).toBeGreaterThanOrEqual(2);
  });
});

describe("Overdue Tasks, Recommendations, Multi-Student Isolation & Upload Guards", () => {
  it("surfaces unsubmitted overdue and pending tasks and hides completed ones", () => {
    const past = new Date(Date.now() - 86400000 * 2).toISOString();
    const future = new Date(Date.now() + 86400000 * 2).toISOString();
    const state = makeBaseState({
      activities: [
        {
          id: "act-overdue",
          course_id: "subject-1",
          subject_id: null,
          created_by: "user-student",
          title: "Missed Worksheet",
          description: "Past due unsubmitted",
          due_at: past,
          max_points: 50,
        },
        {
          id: "act-done",
          course_id: "subject-1",
          subject_id: null,
          created_by: "user-student",
          title: "Submitted Past Task",
          description: "Already submitted",
          due_at: past,
          max_points: 50,
        },
        {
          id: "act-future",
          course_id: "subject-1",
          subject_id: null,
          created_by: "user-student",
          title: "Upcoming Project",
          description: "Due in 2 days",
          due_at: future,
          max_points: 100,
        },
      ],
      submissions: [
        {
          id: "sub-done",
          activity_id: "act-done",
          student_id: "user-student",
          content: "Done",
          status: "submitted",
          submitted_at: past,
          grade: null,
          feedback: null,
          graded_at: null,
        },
      ],
    });

    expect(overdueActivities(state).map((a) => a.id)).toEqual(["act-overdue"]);
    expect(pendingActivities(state).map((a) => a.id)).toEqual(["act-overdue", "act-future"]);

    const recInput = buildRecommendationInput(state);
    expect(recInput.courses[0]?.lessonsTotal).toBe(2);
    expect(recInput.upcomingDeadlines).toHaveLength(3);
  });

  it("isolates Student B submissions and progress from Student A", () => {
    const state = makeBaseState({
      progress: [
        {
          lesson_id: "lesson-1",
          completed: true,
          student_id: "student-b",
          completed_at: "2026-12-05T00:00:00Z",
        },
      ],
      submissions: [
        {
          id: "sub-b",
          activity_id: "act-1",
          student_id: "student-b",
          content: "Other student work",
          status: "submitted",
          submitted_at: "2026-12-05T00:00:00Z",
          grade: null,
          feedback: null,
          graded_at: null,
        },
      ],
    });
    expect(completedLessonCount(state, "subject-1")).toBe(0);
    expect(submissionFor(state, "act-1")).toBeUndefined();
  });

  it("rejects empty files, path traversal filenames, and disallowed executable file types", () => {
    expect(() =>
      validateUploadFile(new File([], "empty.pdf", { type: "application/pdf" })),
    ).toThrow(/empty/i);
    expect(() =>
      validateUploadFile(new File(["abc"], "../secret.pdf", { type: "application/pdf" })),
    ).toThrow(/invalid file name/i);
    expect(() =>
      validateUploadFile(new File(["alert(1)"], "payload.html", { type: "text/html" })),
    ).toThrow(/unsupported file type/i);
    expect(() =>
      validateUploadFile(new File(["valid text"], "notes.pdf", { type: "application/pdf" })),
    ).not.toThrow();
  });
});
