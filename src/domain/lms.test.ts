import { describe, expect, it } from "vitest";
import {
  buildLearningTimeline,
  buildRecommendationInput,
  canAccessSubject,
  canManageSubject,
  certificateEligibility,
  certificateForCourse,
  completedLessonCount,
  filteredMySubjects,
  isSubjectOwner,
  mySubjects,
  needsStudentOnboarding,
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
    assessments: [],
    assessmentQuestions: [],
    assessmentAttempts: [],
    certificates: [],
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
  it("requires onboarding when profile is missing, name matches email local part, or course/year are empty", () => {
    expect(needsStudentOnboarding(null, "student@qcu.edu.ph")).toBe(true);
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

  it("skips onboarding once full name, degree course, and year level are complete", () => {
    const state = makeBaseState();
    expect(needsStudentOnboarding(state.profile, state.user?.email)).toBe(false);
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

describe("Certificate Eligibility, Multi-Student Isolation & Upload Guards", () => {
  it("blocks certificate eligibility until 100% lessons and verified backend assessments pass", () => {
    const baseAssessment = {
      id: "assess-1",
      course_id: "subject-1",
      lesson_id: null,
      title: "Security Checkpoint",
      description: "Core check",
      passing_score: 70,
      time_limit_minutes: 15,
      version: 1,
      is_published: true,
    };

    const incompleteLessons = makeBaseState({
      assessments: [baseAssessment],
      progress: [{ lesson_id: "lesson-1", completed: true, verified: true, student_id: "user-student" }],
    });
    expect(certificateEligibility(incompleteLessons, "subject-1").eligible).toBe(false);

    const unverifiedAssessment = makeBaseState({
      assessments: [baseAssessment],
      progress: [
        { lesson_id: "lesson-1", completed: true, verified: true, student_id: "user-student" },
        { lesson_id: "lesson-2", completed: true, verified: true, student_id: "user-student" },
      ],
      assessmentAttempts: [
        {
          id: "att-forged",
          assessment_id: "assess-1",
          course_id: "subject-1",
          student_id: "user-student",
          answers: {},
          question_results: [],
          score: 3,
          max_score: 3,
          percentage: 100,
          passed: true,
          server_verified: false,
          graded_at: "2026-12-05T00:00:00Z",
          created_at: "2026-12-05T00:00:00Z",
        },
      ],
    });
    expect(certificateEligibility(unverifiedAssessment, "subject-1").eligible).toBe(false);

    const verifiedState = makeBaseState({
      assessments: [baseAssessment],
      progress: [
        { lesson_id: "lesson-1", completed: true, verified: true, student_id: "user-student" },
        { lesson_id: "lesson-2", completed: true, verified: true, student_id: "user-student" },
      ],
      assessmentAttempts: [
        {
          id: "att-real",
          assessment_id: "assess-1",
          course_id: "subject-1",
          student_id: "user-student",
          answers: {},
          question_results: [],
          score: 3,
          max_score: 3,
          percentage: 100,
          passed: true,
          server_verified: true,
          graded_at: "2026-12-05T00:00:00Z",
          created_at: "2026-12-05T00:00:00Z",
        },
      ],
      certificates: [
        {
          id: "cert-1",
          course_id: "subject-1",
          student_id: "user-student",
          certificate_code: "EDV-1234567890",
          student_name: "Ana Santos",
          course_title: "Information Assurance and Security 1",
          verified_progress_pct: 100,
          verified_assessment_pct: 100,
          issued_at: "2026-12-05T00:00:00Z",
        },
      ],
    });
    expect(certificateEligibility(verifiedState, "subject-1").eligible).toBe(true);
    expect(certificateForCourse(verifiedState, "subject-1")?.certificate_code).toBe("EDV-1234567890");
    expect(buildRecommendationInput(verifiedState).courses[0]?.assessmentsPassed).toBe(1);
  });

  it("isolates Student B attempts and certificates from Student A", () => {
    const state = makeBaseState({
      certificates: [
        {
          id: "cert-b",
          course_id: "subject-1",
          student_id: "student-b",
          certificate_code: "EDV-OTHER",
          student_name: "Other Student",
          course_title: "Information Assurance and Security 1",
          verified_progress_pct: 100,
          verified_assessment_pct: 100,
          issued_at: "2026-12-05T00:00:00Z",
        },
      ],
    });
    expect(certificateForCourse(state, "subject-1")).toBeUndefined();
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
