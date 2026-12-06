import type { RecentLessonAccess } from "../lib/format";

export type Role = "student";

export interface Profile {
  id: string;
  email?: string | null;
  full_name: string | null;
  role: string;
  university: string | null;
  department?: string | null;
  program: string | null;
  year_level: string | null;
  semester: string | null;
  last_active_at?: string | null;
  created_at?: string;
}

export interface Lesson {
  id: string;
  course_id?: string;
  title: string;
  content: string | null;
  position: number;
  duration_minutes: number | null;
  is_preview: boolean;
  version?: number;
  updated_at?: string;
}

/**
 * Represents a student's Subject or enrolled self-paced Course (`lms_courses`).
 */
export interface Course {
  id: string;
  instructor_id: string;
  title: string;
  description: string | null;
  category: string | null;
  level: string | null;
  university: string | null;
  department: string | null;
  program: string | null;
  year_level: string | null;
  semester: string | null;
  is_published: boolean;
  join_code?: string;
  created_at?: string;
  lms_lessons?: Lesson[];
}

export interface CatalogCourse {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  level: string | null;
  university: string | null;
  department: string | null;
  program: string | null;
  year_level: string | null;
  semester: string | null;
  lesson_count: number;
  already_enrolled: boolean;
}

export interface Enrollment {
  course_id: string;
  student_id?: string;
  created_at?: string;
}

/**
 * Represents a Topic / Module folder inside a Subject (`lms_subjects`).
 */
export interface Subject {
  id: string;
  course_id: string;
  created_by: string;
  title: string;
  code: string | null;
  description: string | null;
  year_level: string | null;
  semester: string | null;
  position: number;
  is_personal: boolean;
  created_at?: string;
}

export interface Material {
  id: string;
  course_id: string;
  subject_id: string | null;
  uploaded_by: string;
  title: string;
  description: string | null;
  material_type: string;
  storage_path: string | null;
  external_url: string | null;
  is_personal: boolean;
  content_text: string | null;
  version?: number;
  updated_at?: string;
  created_at: string;
}

export type ContentIssueCategory =
  | "incorrect_material"
  | "broken_link"
  | "outdated_content"
  | "other";

export interface ContentReport {
  id: string;
  reporter_id: string;
  course_id: string;
  material_id: string | null;
  lesson_id: string | null;
  issue_category: ContentIssueCategory;
  description: string;
  status: "open" | "under_review" | "resolved";
  created_at: string;
}

export interface Bookmark {
  id: string;
  user_id: string;
  course_id: string | null;
  lesson_id: string | null;
  subject_id: string | null;
  material_id: string | null;
  created_at?: string;
}

export interface Announcement {
  id: string;
  course_id: string;
  created_by: string;
  title: string;
  content: string;
  created_at: string;
  courses?: { title: string } | null;
}

export interface CalendarEvent {
  id: string;
  user_id: string | null;
  course_id: string | null;
  created_by: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
}

export interface Notification {
  id: string;
  user_id: string;
  course_id: string | null;
  created_by: string | null;
  title: string;
  message: string;
  body?: string | null;
  type: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  course_id: string;
  subject_id: string | null;
  created_by: string;
  title: string;
  description: string | null;
  activity_type?: string;
  due_at: string;
  max_points: number;
  created_at?: string;
}

export interface Submission {
  id: string;
  activity_id: string;
  student_id: string;
  content: string;
  attachment_path?: string | null;
  status: string;
  submitted_at: string | null;
  grade: number | null;
  feedback: string | null;
  graded_at: string | null;
  created_at?: string;
}

export interface Progress {
  lesson_id: string;
  completed: boolean;
  verified?: boolean;
  student_id?: string;
  completed_at?: string | null;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  course_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface LoadError {
  code?: string;
  message: string;
}

export type View =
  | "dashboard"
  | "subjects"
  | "subject"
  | "materials"
  | "activities"
  | "calendar"
  | "notes"
  | "progress"
  | "bookmarks"
  | "notifications"
  | "profile"
  | "help";

export type ActivityFilter = "upcoming" | "overdue" | "submitted" | "graded" | "all";
export type SearchType = "all" | "subject" | "lesson" | "topic" | "material" | "activity";
export type BookmarkType = "course" | "lesson" | "subject" | "material";
export type AuthMode = "signin" | "signup" | "forgot" | "recovery";

export interface SearchItem {
  type: Exclude<SearchType, "all">;
  id: string;
  title: string;
  subtitle: string;
  action:
    | "open-subject"
    | "open-lesson"
    | "view-topic-materials"
    | "preview-material"
    | "submit-activity";
  courseId?: string;
  iconName: string;
}

export interface User {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface WorkspaceState {
  user: User | null;
  profile: Profile | null;
  courses: Course[];
  enrollments: Enrollment[];
  subjects: Subject[];
  materials: Material[];
  contentReports: ContentReport[];
  bookmarks: Bookmark[];
  announcements: Announcement[];
  events: CalendarEvent[];
  notifications: Notification[];
  activities: Activity[];
  submissions: Submission[];
  progress: Progress[];
  activityLogs: ActivityLog[];
  recentLessons: RecentLessonAccess[];
  view: View;
  subjectSearch: string;
  subjectCategory: string;
  materialCourse: string;
  materialType: string;
  materialSearch: string;
  activityFilter: ActivityFilter;
  calendarDate: Date;
  selectedCourse: string | null;
  selectedLesson: string | null;
  authMode: AuthMode;
  loading: boolean;
  loadErrors: LoadError[];
  searchQuery: string;
  searchType: SearchType;
  searchIndex: number;
  searchResults: SearchItem[];
  recentSearches: string[];
  sidebarOpen: boolean;
}
