import type {
  Activity,
  BookmarkType,
  Course,
  Profile,
  SearchItem,
  SearchType,
  Subject,
  WorkspaceState,
} from "./types";

/**
 * Checks whether a signed-in student still needs to complete their onboarding info
 * (Full Name, Degree Course/Program, and Year Level).
 */
export function needsStudentOnboarding(
  profile: Profile | null,
  email?: string,
): boolean {
  if (!profile) return true;
  const name = (profile.full_name || "").trim();
  const emailLocal = (email || profile.email || "").split("@")[0]?.trim() || "";
  const hasRealName = Boolean(name && name.toLowerCase() !== emailLocal.toLowerCase());
  const hasCourse = Boolean(profile.program?.trim());
  const hasYear = Boolean(profile.year_level?.trim());
  return !(hasRealName && hasCourse && hasYear);
}

export function isSubjectOwner(state: WorkspaceState, subjectId?: string | null): boolean {
  if (!state.user?.id || !subjectId) return false;
  const subject = courseById(state, subjectId);
  return Boolean(subject && subject.instructor_id === state.user.id);
}

export function isEnrolled(state: WorkspaceState, subjectId: string): boolean {
  const userId = state.user?.id;
  if (!userId) return false;
  return state.enrollments.some(
    (item) =>
      item.course_id === subjectId && (!item.student_id || item.student_id === userId),
  );
}

/**
 * Students can manage any Subject they created themselves.
 */
export function canManageSubject(state: WorkspaceState, subjectId?: string | null): boolean {
  return isSubjectOwner(state, subjectId);
}

export function courseById(state: WorkspaceState, id?: string | null): Course | undefined {
  return state.courses.find((course) => course.id === id);
}

export function subjectById(state: WorkspaceState, id?: string | null): Subject | undefined {
  return state.subjects.find((subject) => subject.id === id);
}

export function activityById(state: WorkspaceState, id?: string | null): Activity | undefined {
  return state.activities.find((activity) => activity.id === id);
}

export function canAccessSubject(state: WorkspaceState, subjectId: string): boolean {
  const subject = courseById(state, subjectId);
  return Boolean(subject && (isSubjectOwner(state, subjectId) || isEnrolled(state, subjectId)));
}

/**
 * Strictly returns deduplicated Subjects that belong to or are enrolled by this student.
 * Never exposes unrelated catalog courses automatically.
 */
export function mySubjects(state: WorkspaceState): Course[] {
  const seen = new Set<string>();
  const result: Course[] = [];
  for (const subject of state.courses) {
    if (seen.has(subject.id)) continue;
    if (isSubjectOwner(state, subject.id) || isEnrolled(state, subject.id)) {
      seen.add(subject.id);
      result.push(subject);
    }
  }
  return result;
}

export function lessonCount(state: WorkspaceState, subjectId: string): number {
  return courseById(state, subjectId)?.lms_lessons?.length || 0;
}

export function completedLessonCount(
  state: WorkspaceState,
  subjectId: string,
  studentId?: string,
): number {
  const targetUser = studentId || state.user?.id;
  const lessons = courseById(state, subjectId)?.lms_lessons || [];
  const done = new Set(
    state.progress
      .filter(
        (item) =>
          item.completed && (!item.student_id || !targetUser || item.student_id === targetUser),
      )
      .map((item) => item.lesson_id),
  );
  return lessons.filter((lesson) => done.has(lesson.id)).length;
}

export function subjectProgress(
  state: WorkspaceState,
  subjectId: string,
  studentId?: string,
): number {
  const total = lessonCount(state, subjectId);
  return total
    ? Math.round((completedLessonCount(state, subjectId, studentId) / total) * 100)
    : 0;
}

export function isBookmarked(
  state: WorkspaceState,
  type: BookmarkType,
  id: string,
): boolean {
  return state.bookmarks.some((item) => item[`${type}_id`] === id);
}

export function submissionFor(state: WorkspaceState, activityId: string) {
  return state.submissions.find(
    (item) => item.activity_id === activityId && item.student_id === state.user?.id,
  );
}

export function upcomingActivities(state: WorkspaceState): Activity[] {
  return state.activities
    .filter(
      (activity) =>
        canAccessSubject(state, activity.course_id) &&
        new Date(activity.due_at) >= new Date(),
    )
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
}

export function filteredMySubjects(state: WorkspaceState): Course[] {
  const source = mySubjects(state);
  const query = state.subjectSearch.toLowerCase().trim();
  return source.filter((subject) => {
    const matchesQuery =
      !query ||
      `${subject.title} ${subject.description || ""} ${subject.category || ""} ${subject.department || ""} ${subject.program || ""}`
        .toLowerCase()
        .includes(query);
    const matchesCategory =
      state.subjectCategory === "all" ||
      (subject.category || "General") === state.subjectCategory;
    return matchesQuery && matchesCategory;
  });
}

export function mutationErrorMessage(
  error: { message: string; code?: string } | null,
  rows: readonly unknown[] | null | undefined,
  noRowsMessage: string,
): string | null {
  if (error) return error.code === "PGRST116" ? noRowsMessage : error.message;
  return rows?.length ? null : noRowsMessage;
}

export function searchItems(state: WorkspaceState, query: string): SearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const items: SearchItem[] = [];
  const matches = (type: SearchType) =>
    state.searchType === "all" || state.searchType === type;

  if (matches("subject")) {
    state.courses.forEach((subject) => {
      if (
        canAccessSubject(state, subject.id) &&
        `${subject.title} ${subject.description || ""} ${subject.category || ""} ${subject.department || ""} ${subject.program || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        items.push({
          type: "subject",
          id: subject.id,
          title: subject.title,
          subtitle: [subject.department, subject.category].filter(Boolean).join(" · ") || "Subject",
          action: "open-subject",
          iconName: "courses",
        });
      }
    });
  }

  if (matches("lesson")) {
    state.courses.forEach((subject) => {
      if (!canAccessSubject(state, subject.id)) return;
      (subject.lms_lessons || []).forEach((lesson) => {
        if (`${lesson.title} ${lesson.content || ""}`.toLowerCase().includes(q)) {
          items.push({
            type: "lesson",
            id: lesson.id,
            title: lesson.title,
            subtitle: `${subject.title} · Lesson ${lesson.position}`,
            action: "open-lesson",
            courseId: subject.id,
            iconName: "book",
          });
        }
      });
    });
  }

  if (matches("topic")) {
    state.subjects.forEach((topic) => {
      if (
        canAccessSubject(state, topic.course_id) &&
        `${topic.title} ${topic.code || ""} ${topic.description || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        items.push({
          type: "topic",
          id: topic.id,
          title: topic.title,
          subtitle: courseById(state, topic.course_id)?.title || "Module",
          action: "view-topic-materials",
          iconName: "subjects",
        });
      }
    });
  }

  if (matches("material")) {
    state.materials.forEach((material) => {
      if (
        canAccessSubject(state, material.course_id) &&
        `${material.title} ${material.description || ""} ${material.content_text || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        items.push({
          type: "material",
          id: material.id,
          title: material.title,
          subtitle: material.content_text?.toLowerCase().includes(q)
            ? "Match found in document content"
            : courseById(state, material.course_id)?.title || "Study material",
          action: "preview-material",
          iconName: material.external_url
            ? "link"
            : material.material_type === "image"
              ? "image"
              : "file",
        });
      }
    });
  }

  if (matches("activity")) {
    state.activities.forEach((activity) => {
      if (
        canAccessSubject(state, activity.course_id) &&
        `${activity.title} ${activity.description || ""}`.toLowerCase().includes(q)
      ) {
        items.push({
          type: "activity",
          id: activity.id,
          title: activity.title,
          subtitle: courseById(state, activity.course_id)?.title || "Assignment",
          action: "submit-activity",
          iconName: "activities",
        });
      }
    });
  }

  return items.slice(0, 40);
}

export interface LearningTimelineItem {
  id: string;
  kind: "lesson" | "submission" | "grade" | "subject" | "material" | "assessment" | "certificate";
  title: string;
  subtitle: string;
  timestamp: string;
}

export function assessmentsForCourse(state: WorkspaceState, courseId: string) {
  return state.assessments.filter((item) => item.course_id === courseId && item.is_published);
}

export function questionsForAssessment(state: WorkspaceState, assessmentId: string) {
  return state.assessmentQuestions
    .filter((q) => q.assessment_id === assessmentId)
    .sort((a, b) => a.position - b.position);
}

export function attemptsForAssessment(state: WorkspaceState, assessmentId: string) {
  return state.assessmentAttempts
    .filter(
      (a) =>
        a.assessment_id === assessmentId &&
        (!state.user?.id || a.student_id === state.user.id),
    )
    .sort(
      (a, b) =>
        new Date(b.graded_at || b.created_at).getTime() -
        new Date(a.graded_at || a.created_at).getTime(),
    );
}

export function bestAttemptFor(state: WorkspaceState, assessmentId: string) {
  const attempts = attemptsForAssessment(state, assessmentId);
  if (!attempts.length) return null;
  return attempts.reduce((best, item) =>
    item.percentage > best.percentage ? item : best,
  );
}

export function certificateForCourse(state: WorkspaceState, courseId: string) {
  return state.certificates.find(
    (cert) =>
      cert.course_id === courseId &&
      (!state.user?.id || cert.student_id === state.user.id),
  );
}

export interface CertificateEligibility {
  eligible: boolean;
  lessonsTotal: number;
  lessonsCompleted: number;
  assessmentsTotal: number;
  assessmentsPassed: number;
  reason: string | null;
}

export function certificateEligibility(
  state: WorkspaceState,
  courseId: string,
): CertificateEligibility {
  const lessonsTotal = lessonCount(state, courseId);
  const lessonsCompleted = completedLessonCount(state, courseId);
  const assessments = assessmentsForCourse(state, courseId);
  const assessmentsTotal = assessments.length;
  const assessmentsPassed = assessments.filter((a) =>
    attemptsForAssessment(state, a.id).some((att) => att.passed && att.server_verified),
  ).length;

  if (lessonsTotal === 0) {
    return {
      eligible: false,
      lessonsTotal,
      lessonsCompleted,
      assessmentsTotal,
      assessmentsPassed,
      reason: "At least one lesson must exist and be completed.",
    };
  }
  if (lessonsCompleted < lessonsTotal) {
    return {
      eligible: false,
      lessonsTotal,
      lessonsCompleted,
      assessmentsTotal,
      assessmentsPassed,
      reason: `Complete ${lessonsTotal - lessonsCompleted} remaining lesson(s) first.`,
    };
  }
  if (assessmentsTotal > 0 && assessmentsPassed < assessmentsTotal) {
    return {
      eligible: false,
      lessonsTotal,
      lessonsCompleted,
      assessmentsTotal,
      assessmentsPassed,
      reason: `Pass ${assessmentsTotal - assessmentsPassed} required assessment(s) to unlock certificate.`,
    };
  }

  return {
    eligible: true,
    lessonsTotal,
    lessonsCompleted,
    assessmentsTotal,
    assessmentsPassed,
    reason: null,
  };
}

export function buildRecommendationInput(state: WorkspaceState) {
  return {
    courses: mySubjects(state).map((course) => {
      const assessments = assessmentsForCourse(state, course.id);
      const passedCount = assessments.filter((a) =>
        attemptsForAssessment(state, a.id).some((att) => att.passed),
      ).length;
      return {
        id: course.id,
        title: course.title,
        lessonsTotal: lessonCount(state, course.id),
        lessonsCompleted: completedLessonCount(state, course.id),
        assessmentsPassed: passedCount,
        assessmentsTotal: assessments.length,
      };
    }),
    upcomingDeadlines: state.activities
      .filter((a) => canAccessSubject(state, a.course_id))
      .map((a) => ({
        id: a.id,
        title: a.title,
        courseTitle: courseById(state, a.course_id)?.title || "Subject",
        dueAt: a.due_at,
        submitted: Boolean(submissionFor(state, a.id)),
      })),
  };
}

export function buildLearningTimeline(state: WorkspaceState): LearningTimelineItem[] {
  const items: LearningTimelineItem[] = [];

  for (const subject of mySubjects(state)) {
    if (!subject.created_at) continue;
    items.push({
      id: `sub-${subject.id}`,
      kind: "subject",
      title: `Subject active: ${subject.title}`,
      subtitle: subject.department || subject.category || "Subject",
      timestamp: subject.created_at,
    });
  }

  for (const prog of state.progress) {
    if (!prog.completed) continue;
    let foundSubject: Course | undefined;
    let foundLessonTitle = "Lesson completed";
    for (const subject of state.courses) {
      const lesson = subject.lms_lessons?.find((l) => l.id === prog.lesson_id);
      if (lesson) {
        foundSubject = subject;
        foundLessonTitle = lesson.title;
        break;
      }
    }
    if (foundSubject && canAccessSubject(state, foundSubject.id)) {
      items.push({
        id: `prog-${prog.lesson_id}`,
        kind: "lesson",
        title: `Completed lesson: ${foundLessonTitle}`,
        subtitle: foundSubject.title,
        timestamp: prog.completed_at || foundSubject.created_at || new Date().toISOString(),
      });
    }
  }

  for (const att of state.assessmentAttempts) {
    if (att.student_id !== state.user?.id) continue;
    const assessment = state.assessments.find((a) => a.id === att.assessment_id);
    items.push({
      id: `att-${att.id}`,
      kind: "assessment",
      title: `${att.passed ? "Passed" : "Completed"} ${assessment?.title || "Assessment"} (${att.percentage}%)`,
      subtitle: courseById(state, att.course_id)?.title || "Assessment",
      timestamp: att.graded_at || att.created_at,
    });
  }

  for (const cert of state.certificates) {
    if (cert.student_id !== state.user?.id) continue;
    items.push({
      id: `cert-${cert.id}`,
      kind: "certificate",
      title: `Earned verified certificate (${cert.certificate_code})`,
      subtitle: cert.course_title,
      timestamp: cert.issued_at,
    });
  }

  for (const sub of state.submissions) {
    if (sub.student_id !== state.user?.id) continue;
    const activity = activityById(state, sub.activity_id);
    if (!activity) continue;
    const subject = courseById(state, activity.course_id);
    if (sub.graded_at && sub.grade != null) {
      items.push({
        id: `grade-${sub.id}`,
        kind: "grade",
        title: `Verified score ${sub.grade}/${activity.max_points || 100} · ${activity.title}`,
        subtitle: subject?.title || "Assignment",
        timestamp: sub.graded_at,
      });
    } else if (sub.submitted_at) {
      items.push({
        id: `subm-${sub.id}`,
        kind: "submission",
        title: `Completed assignment: ${activity.title}`,
        subtitle: subject?.title || "Assignment",
        timestamp: sub.submitted_at,
      });
    }
  }

  for (const mat of state.materials) {
    if (mat.uploaded_by !== state.user?.id) continue;
    items.push({
      id: `mat-${mat.id}`,
      kind: "material",
      title: `Uploaded: ${mat.title}`,
      subtitle: courseById(state, mat.course_id)?.title || "Material",
      timestamp: mat.created_at,
    });
  }

  return items
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 10);
}
