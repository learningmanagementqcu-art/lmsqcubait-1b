export type Role = "student" | "instructor" | "admin";

export interface Profile {
  id: string;
  full_name: string | null;
  role: Role;
  university: string | null;
  department?: string | null;
  program: string | null;
  year_level: string | null;
  semester: string | null;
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
}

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
  join_code: string;
  created_at?: string;
  lms_lessons?: Lesson[];
}

export interface Enrollment {
  course_id: string;
  created_at?: string;
}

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
  student_id?: string;
  completed_at?: string | null;
}

export interface LoadError {
  code?: string;
  message: string;
}

export type View = "home" | "dashboard" | "courses" | "course" | "subjects" | "materials" | "activities" | "calendar" | "announcements" | "progress" | "bookmarks" | "notifications" | "profile" | "admin" | "help";
export type CourseTab = "learning" | "teaching";
export type ActivityFilter = "upcoming" | "submitted" | "all";
export type SearchType = "all" | "course" | "lesson" | "subject" | "material" | "activity";
export type BookmarkType = "course" | "lesson" | "subject" | "material";

export interface SearchItem {
  type: Exclude<SearchType, "all">;
  id: string;
  title: string;
  subtitle: string;
  action: "open-course" | "open-lesson" | "view-subject-materials" | "preview-material" | "review-activity" | "submit-activity";
  courseId?: string;
  iconName: string;
}

export interface WorkspaceState {
  user: User | null;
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
  view: View;
  courseTab: CourseTab;
  courseSearch: string;
  courseCategory: string;
  subjectCourse: string;
  subjectSearch: string;
  materialCourse: string;
  materialType: string;
  materialSearch: string;
  activityFilter: ActivityFilter;
  calendarDate: Date;
  selectedCourse: string | null;
  selectedLesson: string | null;
  authMode: "signin" | "signup";
  loading: boolean;
  loadErrors: LoadError[];
  searchQuery: string;
  searchType: SearchType;
  searchIndex: number;
  searchResults: SearchItem[];
  recentSearches: string[];
  sidebarOpen: boolean;
}

export interface User {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}
