import type { Activity, BookmarkType, Course, CourseTab, SearchItem, SearchType, Subject, WorkspaceState } from "./types";

export function isEnrolled(state: WorkspaceState, courseId: string): boolean {
  return state.enrollments.some((item) => item.course_id === courseId);
}

export function isInstructor(state: WorkspaceState, courseId: string): boolean {
  return state.courses.some((course) => course.id === courseId && course.instructor_id === state.user?.id);
}

export function canManage(state: WorkspaceState, courseId: string): boolean {
  return isInstructor(state, courseId) || state.profile?.role === "admin";
}

export function canCreateCourse(state: WorkspaceState): boolean {
  return state.profile?.role === "instructor" || state.profile?.role === "admin";
}

export function isAdmin(state: WorkspaceState): boolean {
  return state.profile?.role === "admin";
}

export function isSubmissionReviewer(state: WorkspaceState): boolean {
  return state.profile?.role === "instructor" || isAdmin(state);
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

export function canAccessCourse(state: WorkspaceState, courseId: string): boolean {
  const course = courseById(state, courseId);
  return Boolean(course && (course.instructor_id === state.user?.id || isEnrolled(state, courseId) || isAdmin(state)));
}

export function enrolledCourses(state: WorkspaceState): Course[] {
  return state.courses.filter((course) => isEnrolled(state, course.id) || course.instructor_id === state.user?.id);
}

export function lessonCount(state: WorkspaceState, courseId: string): number {
  return courseById(state, courseId)?.lms_lessons?.length || 0;
}

export function completedLessonCount(state: WorkspaceState, courseId: string): number {
  const lessons = courseById(state, courseId)?.lms_lessons || [];
  const done = new Set(state.progress.filter((item) => item.completed).map((item) => item.lesson_id));
  return lessons.filter((lesson) => done.has(lesson.id)).length;
}

export function courseProgress(state: WorkspaceState, courseId: string): number {
  const total = lessonCount(state, courseId);
  return total ? Math.round((completedLessonCount(state, courseId) / total) * 100) : 0;
}

export function isBookmarked(state: WorkspaceState, type: BookmarkType, id: string): boolean {
  return state.bookmarks.some((item) => item[`${type}_id`] === id);
}

export function submissionFor(state: WorkspaceState, activityId: string) {
  return state.submissions.find((item) => item.activity_id === activityId && item.student_id === state.user?.id);
}

export function activitySubmissions(state: WorkspaceState, activityId: string) {
  return state.submissions.filter((item) => item.activity_id === activityId);
}

export function upcomingActivities(state: WorkspaceState): Activity[] {
  return state.activities
    .filter((activity) => canAccessCourse(state, activity.course_id) && new Date(activity.due_at) >= new Date())
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
}

export function filteredCourses(state: WorkspaceState, tab: CourseTab = state.courseTab): Course[] {
  const teaching = state.courses.filter((course) => course.instructor_id === state.user?.id || isAdmin(state));
  const learning = enrolledCourses(state);
  const source = tab === "teaching" ? teaching : learning;
  const query = state.courseSearch.toLowerCase();
  return source.filter((course) => {
    const matchesQuery = `${course.title} ${course.description} ${course.category} ${course.university} ${course.program}`.toLowerCase().includes(query);
    const matchesCategory = state.courseCategory === "all" || (course.category || "General") === state.courseCategory;
    return matchesQuery && matchesCategory;
  });
}

export function mutationErrorMessage(error: { message: string; code?: string } | null, rows: readonly unknown[] | null | undefined, noRowsMessage: string): string | null {
  if (error) return error.code === "PGRST116" ? noRowsMessage : error.message;
  return rows?.length ? null : noRowsMessage;
}

export function searchItems(state: WorkspaceState, query: string): SearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const items: SearchItem[] = [];
  const matches = (type: SearchType) => state.searchType === "all" || state.searchType === type;
  if (matches("course")) state.courses.forEach((course) => {
    if (canAccessCourse(state, course.id) && `${course.title} ${course.description} ${course.category} ${course.university} ${course.program}`.toLowerCase().includes(q)) {
      items.push({ type: "course", id: course.id, title: course.title, subtitle: [course.category, course.university].filter(Boolean).join(" · "), action: "open-course", iconName: "courses" });
    }
  });
  if (matches("lesson")) state.courses.forEach((course) => {
    if (!canAccessCourse(state, course.id)) return;
    (course.lms_lessons || []).forEach((lesson) => {
      if (`${lesson.title} ${lesson.content}`.toLowerCase().includes(q)) {
        items.push({ type: "lesson", id: lesson.id, title: lesson.title, subtitle: `${course.title} · Lesson ${lesson.position}`, action: "open-lesson", courseId: course.id, iconName: "book" });
      }
    });
  });
  if (matches("subject")) state.subjects.forEach((subject) => {
    if (canAccessCourse(state, subject.course_id) && `${subject.title} ${subject.code} ${subject.description}`.toLowerCase().includes(q)) {
      items.push({ type: "subject", id: subject.id, title: subject.title, subtitle: courseById(state, subject.course_id)?.title || "Subject", action: "view-subject-materials", iconName: "subjects" });
    }
  });
  if (matches("material")) state.materials.forEach((material) => {
    if (canAccessCourse(state, material.course_id) && `${material.title} ${material.description} ${material.content_text || ""}`.toLowerCase().includes(q)) {
      items.push({ type: "material", id: material.id, title: material.title, subtitle: material.content_text?.toLowerCase().includes(q) ? "Match found in document content" : "Learning material", action: "preview-material", iconName: material.external_url ? "link" : material.material_type === "image" ? "image" : "file" });
    }
  });
  if (matches("activity")) state.activities.forEach((activity) => {
    if (canAccessCourse(state, activity.course_id) && `${activity.title} ${activity.description}`.toLowerCase().includes(q)) {
      items.push({ type: "activity", id: activity.id, title: activity.title, subtitle: courseById(state, activity.course_id)?.title || "Activity", action: canManage(state, activity.course_id) ? "review-activity" : "submit-activity", iconName: "activities" });
    }
  });
  return items.slice(0, 40);
}
