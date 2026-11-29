import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { db } from "../lib/supabase";
import { displayName, readRecentSearches, rememberRecentSearches, uid } from "../lib/format";
import { activityById, canCreateCourse, canManage, isAdmin, isBookmarked, mutationErrorMessage, submissionFor } from "../domain/lms";
import { loadWorkspaceData } from "../services/workspace";
import { extractMaterialText, materialTypeFor, signedMaterialUrl, uploadStorageFile } from "../services/materials";
import type { Activity, BookmarkType, Course, LoadError, Profile, Role, SearchItem, User, View, WorkspaceState } from "../domain/types";

export type ModalState =
  | { type: "auth"; notice?: string }
  | { type: "course"; id?: string }
  | { type: "subject"; courseId?: string }
  | { type: "lesson"; courseId: string }
  | { type: "material" }
  | { type: "activity" }
  | { type: "announcement" }
  | { type: "event" }
  | { type: "submission"; activityId: string }
  | { type: "review"; activityId: string }
  | { type: "grade"; submissionId: string }
  | { type: "lesson-view"; courseId: string; lessonId: string }
  | { type: "material-preview"; materialId: string }
  | { type: "event-view"; eventId: string }
  | null;

export interface CourseInput {
  id?: string;
  title: string;
  description: string;
  category: string;
  level: string;
  university: string;
  department: string;
  program: string;
  year_level: string;
  semester: string;
  is_published: boolean;
  join_code?: string;
}

export interface SubjectInput {
  course_id: string;
  title: string;
  code: string;
  description: string;
  year_level: string;
  semester: string;
}

export interface LessonInput { title: string; content: string; position: number; duration_minutes: number }
export interface MaterialInput { course_id: string; subject_id: string; title: string; description: string; material_type: string; external_url: string; is_personal: boolean; file: File | null }
export interface ActivityInput { course_id: string; subject_id: string; title: string; description: string; due_at: string; max_points: number }
export interface AnnouncementInput { course_id: string; title: string; content: string }
export interface EventInput { title: string; description: string; starts_at: string; ends_at: string; course_id: string }
export interface ProfileInput { full_name: string; university: string; program: string; year_level: string; semester: string }

interface ToastState { message: string; bad: boolean }
interface WorkspaceContextValue {
  state: WorkspaceState;
  booting: boolean;
  modal: ModalState;
  searchOpen: boolean;
  toast: ToastState | null;
  update: (patch: Partial<WorkspaceState>) => void;
  navigate: (view: View) => void;
  openAuth: (mode?: "signin" | "signup") => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  setSearchOpen: (open: boolean) => void;
  rememberSearch: (query: string) => void;
  chooseSearch: (item: SearchItem) => void;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string) => Promise<"signed-in" | "confirm" | false>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  saveCourse: (input: CourseInput) => Promise<boolean>;
  saveSubject: (input: SubjectInput) => Promise<boolean>;
  saveLesson: (courseId: string, input: LessonInput) => Promise<boolean>;
  saveMaterial: (input: MaterialInput) => Promise<boolean>;
  saveActivity: (input: ActivityInput) => Promise<boolean>;
  saveSubmission: (activityId: string, content: string) => Promise<boolean>;
  saveGrade: (submissionId: string, grade: number, feedback: string) => Promise<boolean>;
  saveAnnouncement: (input: AnnouncementInput) => Promise<boolean>;
  saveEvent: (input: EventInput) => Promise<boolean>;
  saveProfile: (input: ProfileInput) => Promise<boolean>;
  setUserRole: (id: string, role: Role) => Promise<boolean>;
  toggleBookmark: (type: BookmarkType, id: string) => Promise<boolean>;
  joinCourse: (code: string) => Promise<boolean>;
  toggleProgress: (courseId: string, lessonId: string) => Promise<boolean>;
  previewMaterial: (id: string) => Promise<void>;
  downloadMaterial: (id: string) => Promise<void>;
  deleteMaterial: (id: string) => Promise<boolean>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  copyDiagnostics: () => Promise<void>;
  showError: (message: string) => void;
  notify: (message: string) => void;
  viewSubjectMaterials: (subjectId: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function initialState(): WorkspaceState {
  return {
    user: null, profile: null, profiles: [], courses: [], enrollments: [], subjects: [], materials: [], bookmarks: [], announcements: [], events: [], notifications: [], activities: [], submissions: [], progress: [],
    view: "dashboard", courseTab: "learning", courseSearch: "", courseCategory: "all", subjectCourse: "all", subjectSearch: "", materialCourse: "all", materialType: "all", materialSearch: "", activityFilter: "upcoming",
    calendarDate: new Date(), selectedCourse: null, selectedLesson: null, authMode: "signin", loading: false, loadErrors: [], searchQuery: "", searchType: "all", searchIndex: 0, searchResults: [], recentSearches: [], sidebarOpen: false
  };
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(initialState);
  const stateRef = useRef(state);
  const [booting, setBooting] = useState(true);
  const [modal, setModal] = useState<ModalState>(null);
  const [searchOpen, setSearchOpenState] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspaceRequest = useRef(0);
  const authRequest = useRef(0);
  const accountRequest = useRef(0);

  const update = useCallback((patch: Partial<WorkspaceState>) => {
    setState((current) => {
      const next = { ...current, ...patch };
      stateRef.current = next;
      return next;
    });
  }, []);

  const notify = useCallback((message: string, bad = false) => {
    setToast({ message, bad });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);
  const showError = useCallback((message: string) => notify(message, true), [notify]);

  const closeModal = useCallback(() => {
    setModal(null);
    update({ selectedLesson: null });
  }, [update]);

  const refresh = useCallback(async () => {
    const current = stateRef.current;
    if (!current.user) return;
    const userId = current.user.id;
    const requestId = ++workspaceRequest.current;
    update({ loading: true, loadErrors: [] });
    try {
      const snapshot = await loadWorkspaceData(userId, current.user.email);
      if (stateRef.current.user?.id !== userId || workspaceRequest.current !== requestId) return;
      update({ ...snapshot, loading: false });
    } catch (error) {
      if (stateRef.current.user?.id !== userId || workspaceRequest.current !== requestId) return;
      update({ loading: false, loadErrors: [{ message: errorMessage(error) }] });
    }
  }, [update]);

  const adoptUser = useCallback((user: User) => {
    workspaceRequest.current += 1;
    accountRequest.current += 1;
    const next = { ...initialState(), user, recentSearches: readRecentSearches(user.id), loading: true };
    stateRef.current = next;
    setState(next);
    setBooting(false);
    setModal(null);
    setSearchOpenState(false);
    void refresh();
  }, [refresh]);

  const resetWorkspace = useCallback(() => {
    workspaceRequest.current += 1;
    accountRequest.current += 1;
    const next = { ...initialState(), recentSearches: readRecentSearches() };
    stateRef.current = next;
    setState(next);
    setModal(null);
    setSearchOpenState(false);
    setBooting(false);
  }, []);

  useEffect(() => {
    let active = true;
    const requestId = ++authRequest.current;
    localStorage.removeItem("learnspace.recentSearches");
    db.auth.getSession().then(({ data, error }) => {
      if (!active || authRequest.current !== requestId) return;
      if (error || !data.session?.user) { resetWorkspace(); return; }
      if (stateRef.current.user?.id === data.session.user.id) {
        update({ user: data.session.user });
        setBooting(false);
      } else adoptUser(data.session.user);
    }).catch(() => { if (active && authRequest.current === requestId) resetWorkspace(); });
    const { data: { subscription } } = db.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      authRequest.current += 1;
      if (session?.user) {
        if (stateRef.current.user?.id !== session.user.id) adoptUser(session.user);
        else {
          const next = { ...stateRef.current, user: session.user };
          stateRef.current = next;
          setState(next);
          setBooting(false);
          if (event === "USER_UPDATED") void refresh();
        }
      } else resetWorkspace();
    });
    return () => {
      active = false;
      subscription.unsubscribe();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [adoptUser, refresh, resetWorkspace, update]);

  const navigate = useCallback((view: View) => {
    update({ view, selectedCourse: null, sidebarOpen: false, ...(view === "courses" ? { courseSearch: "" } : {}) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [update]);

  const openAuth = useCallback((mode: "signin" | "signup" = "signin") => {
    update({ authMode: mode });
    setModal({ type: "auth" });
  }, [update]);
  const openModal = useCallback((next: ModalState) => setModal(next), []);

  const setSearchOpen = useCallback((open: boolean) => {
    setSearchOpenState(open);
    if (!open) update({ searchQuery: "", searchResults: [], searchIndex: 0 });
  }, [update]);

  const rememberSearch = useCallback((query: string) => {
    const current = stateRef.current;
    update({ recentSearches: rememberRecentSearches(current.user?.id, query, current.recentSearches) });
  }, [update]);

  const signIn = useCallback(async (email: string, password: string) => {
    const accountRequestId = accountRequest.current;
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (accountRequest.current !== accountRequestId) return false;
    if (error) { showError(error.message); return false; }
    if (data.user) {
      if (stateRef.current.user?.id === data.user.id) update({ user: data.user });
      else adoptUser(data.user);
    }
    return true;
  }, [adoptUser, showError, update]);

  const signUp = useCallback(async (email: string, password: string) => {
    const accountRequestId = accountRequest.current;
    const { data, error } = await db.auth.signUp({ email, password });
    if (accountRequest.current !== accountRequestId) return false;
    if (error) { showError(error.message); return false; }
    if (!data.session) {
      update({ authMode: "signin" });
      setModal({ type: "auth", notice: "Account created. Check your email to confirm, then sign in." });
      return "confirm";
    }
    if (data.user) {
      if (stateRef.current.user?.id === data.user.id) update({ user: data.user });
      else adoptUser(data.user);
    }
    return "signed-in";
  }, [adoptUser, showError, update]);

  const signOut = useCallback(async () => {
    resetWorkspace();
    const accountRequestId = accountRequest.current;
    try {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (accountRequest.current !== accountRequestId) return;
      if (error) showError(`Signed out of this workspace, but Supabase reported: ${error.message}`);
    } catch (error) {
      if (accountRequest.current !== accountRequestId) return;
      showError(`Signed out of this workspace, but Supabase reported: ${errorMessage(error)}`);
    }
  }, [resetWorkspace, showError]);

  const saveCourse = useCallback(async (input: CourseInput) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    if (!input.id && !canCreateCourse(current)) { showError("Only instructors and administrators can create official courses."); return false; }
    if (!input.title.trim()) { showError("Enter a course title."); return false; }
    const joinCode = input.join_code?.trim().toUpperCase() || "";
    if (joinCode && !/^[A-Z0-9]{8,16}$/.test(joinCode)) { showError("The join code must contain 8–16 letters or numbers."); return false; }
    const payload = {
      title: input.title.trim(), description: input.description.trim(), category: input.category.trim() || "General", level: input.level,
      university: input.university.trim(), department: input.department.trim(), program: input.program.trim(), year_level: input.year_level,
      semester: input.semester, is_published: input.is_published, ...(joinCode ? { join_code: joinCode } : {})
    };
    let result;
    if (input.id) {
      let query = db.from("lms_courses").update(payload).eq("id", input.id);
      if (!isAdmin(current)) query = query.eq("instructor_id", current.user.id);
      result = await query.select("id");
    } else {
      result = await db.from("lms_courses").insert({ ...payload, instructor_id: current.user.id }).select("id");
    }
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, input.id ? "Course could not be updated. It may no longer be available." : "Course could not be created.");
    if (result.error?.code === "23505") { showError("That join code is already in use. Choose another code."); return false; }
    if (failure) { showError(failure); return false; }
    closeModal();
    notify(input.id ? "Course updated" : "Course created");
    await refresh();
    return true;
  }, [closeModal, notify, refresh, showError]);

  const saveSubject = useCallback(async (input: SubjectInput) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const payload = {
      course_id: input.course_id, title: input.title.trim(), code: input.code.trim() || null, description: input.description.trim(),
      year_level: input.year_level, semester: input.semester, position: current.subjects.filter((item) => item.course_id === input.course_id).length + 1,
      created_by: current.user.id, is_personal: !canManage(current, input.course_id)
    };
    const result = await db.from("lms_subjects").insert(payload).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Subject could not be added.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify("Subject added"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveLesson = useCallback(async (courseId: string, input: LessonInput) => {
    const current = stateRef.current;
    if (!canManage(current, courseId)) { showError("You are not allowed to add lessons to this course."); return false; }
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_lessons").insert({ course_id: courseId, title: input.title.trim(), content: input.content.trim(), position: input.position || current.courses.find((course) => course.id === courseId)?.lms_lessons?.length! + 1, duration_minutes: input.duration_minutes, is_preview: false }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Lesson could not be saved.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify("Lesson saved"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveMaterial = useCallback(async (input: MaterialInput) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    if (!input.file && !input.external_url.trim()) { showError("Choose a file or enter an external URL."); return false; }
    if (input.file && input.external_url.trim()) { showError("Choose either a file or an external URL, not both."); return false; }
    if (input.file && input.file.size > 20 * 1024 * 1024) { showError("File exceeds the 20 MB upload limit."); return false; }
    if (input.external_url.trim()) {
      try {
        const url = new URL(input.external_url.trim());
        if (!["http:", "https:"].includes(url.protocol)) { showError("Only HTTP and HTTPS links are allowed."); return false; }
      } catch { showError("Enter a valid HTTP or HTTPS URL, including the full domain."); return false; }
    }
    let storagePath: string | null = null;
    try {
      const contentText = await extractMaterialText(input.file);
      if (accountRequest.current !== accountRequestId) return false;
      storagePath = await uploadStorageFile(input.file, input.course_id, current.user.id, input.is_personal);
      if (accountRequest.current !== accountRequestId) return false;
      const payload = {
        course_id: input.course_id, subject_id: input.subject_id || null, uploaded_by: current.user.id, title: input.title.trim(), description: input.description.trim(),
        material_type: materialTypeFor(input.file, input.material_type), storage_path: storagePath, external_url: input.external_url.trim() || null,
        is_personal: input.is_personal, content_text: contentText || null
      };
      const result = await db.from("lms_materials").insert(payload).select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(result.error, result.data, "Material could not be saved after upload.");
      if (failure) throw new Error(failure);
      closeModal(); notify("Material uploaded"); await refresh(); return true;
    } catch (error) {
      if (accountRequest.current !== accountRequestId) return false;
      if (storagePath) await db.storage.from("lms-materials").remove([storagePath]);
      if (accountRequest.current !== accountRequestId) return false;
      showError(errorMessage(error)); return false;
    }
  }, [closeModal, notify, refresh, showError]);

  const saveActivity = useCallback(async (input: ActivityInput) => {
    const current = stateRef.current;
    if (!current.user || !canManage(current, input.course_id)) { showError("You are not allowed to create an activity for this course."); return false; }
    const accountRequestId = accountRequest.current;
    const dueAt = new Date(input.due_at);
    if (Number.isNaN(dueAt.getTime())) { showError("Choose a valid activity deadline."); return false; }
    if (!Number.isFinite(input.max_points) || input.max_points <= 0) { showError("Maximum score must be greater than zero."); return false; }
    const result = await db.from("lms_activities").insert({ course_id: input.course_id, subject_id: input.subject_id || null, created_by: current.user.id, title: input.title.trim(), description: input.description.trim(), due_at: dueAt.toISOString(), max_points: input.max_points }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Activity could not be created.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify("Activity created"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveSubmission = useCallback(async (activityId: string, content: string) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const activity = activityById(current, activityId);
    if (!activity || !content.trim()) { showError("Write your response before submitting."); return false; }
    const existing = submissionFor(current, activityId);
    if (existing?.grade != null) { showError("Graded submissions cannot be changed."); return false; }
    const result = existing
      ? await db.from("lms_submissions").update({ content: content.trim(), status: "submitted", submitted_at: new Date().toISOString() }).eq("id", existing.id).eq("student_id", current.user.id).select("id")
      : await db.from("lms_submissions").insert({ activity_id: activityId, student_id: current.user.id, content: content.trim(), status: "submitted", submitted_at: new Date().toISOString() }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, existing ? "Submission could not be updated. It may have been graded or removed." : "Activity could not be submitted.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify(existing ? "Submission updated" : "Activity submitted"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveGrade = useCallback(async (submissionId: string, grade: number, feedback: string) => {
    const current = stateRef.current;
    const submission = current.submissions.find((item) => item.id === submissionId);
    const activity = submission ? activityById(current, submission.activity_id) : null;
    if (!current.user || !submission || !activity || !canManage(current, activity.course_id)) { showError("You are not allowed to grade this submission."); return false; }
    const accountRequestId = accountRequest.current;
    const maxPoints = Number(activity.max_points || 100);
    if (!Number.isFinite(grade) || grade < 0 || grade > maxPoints) { showError(`Enter a grade between 0 and ${maxPoints}.`); return false; }
    const result = await db.from("lms_submissions").update({ grade, feedback: feedback.trim() || null, status: "graded", graded_at: new Date().toISOString() }).eq("id", submission.id).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Grade could not be saved. The submission may no longer be available.");
    if (failure) { showError(failure); return false; }
    const { error: notificationError } = await db.from("lms_notifications").insert({ user_id: submission.student_id, course_id: activity.course_id, created_by: current.user.id, title: "Grade posted", message: `${activity.title}: ${grade}/${maxPoints}${feedback.trim() ? ` — ${feedback.trim()}` : ""}`, type: "grade" });
    if (accountRequest.current !== accountRequestId) return false;
    closeModal(); notify("Grade saved");
    if (notificationError) showError("Grade saved, but the student notification could not be created.");
    await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveAnnouncement = useCallback(async (input: AnnouncementInput) => {
    const current = stateRef.current;
    if (!current.user || !canManage(current, input.course_id)) { showError("You are not allowed to post in this course."); return false; }
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_announcements").insert({ course_id: input.course_id, created_by: current.user.id, title: input.title.trim(), content: input.content.trim() }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Announcement could not be posted.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify("Announcement posted"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveEvent = useCallback(async (input: EventInput) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const courseId = input.course_id || null;
    const isCourseEvent = Boolean(courseId && canManage(current, courseId));
    if (courseId && !isCourseEvent) { showError("Only instructors can add course calendar events. Create a personal reminder instead."); return false; }
    const startsAt = new Date(input.starts_at);
    const endsAt = input.ends_at ? new Date(input.ends_at) : null;
    if (Number.isNaN(startsAt.getTime())) { showError("Choose a valid event start date and time."); return false; }
    if (endsAt && Number.isNaN(endsAt.getTime())) { showError("Choose a valid event end date and time."); return false; }
    if (endsAt && endsAt < startsAt) { showError("Event end time must be after the start time."); return false; }
    const result = await db.from("lms_calendar_events").insert({ user_id: isCourseEvent ? null : current.user.id, course_id: isCourseEvent ? courseId : null, created_by: current.user.id, title: input.title.trim(), description: input.description.trim(), starts_at: startsAt.toISOString(), ends_at: endsAt ? endsAt.toISOString() : null }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Event could not be added.");
    if (failure) { showError(failure); return false; }
    closeModal(); notify("Event added"); await refresh(); return true;
  }, [closeModal, notify, refresh, showError]);

  const saveProfile = useCallback(async (input: ProfileInput) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_profiles").upsert({ id: current.user.id, full_name: input.full_name.trim(), university: input.university.trim(), program: input.program.trim(), year_level: input.year_level, semester: input.semester }, { onConflict: "id" }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Profile could not be updated.");
    if (failure) { showError(failure); return false; }
    notify("Profile updated"); await refresh(); return true;
  }, [notify, refresh, showError]);

  const setUserRole = useCallback(async (id: string, role: Role) => {
    const current = stateRef.current;
    if (!isAdmin(current) || !current.user || id === current.user.id || !["student", "instructor", "admin"].includes(role)) return false;
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_profiles").update({ role }).eq("id", id).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Role could not be updated. The profile may no longer be available.");
    if (failure) { showError(failure); return false; }
    notify(`Role updated to ${role}`); await refresh(); return true;
  }, [notify, refresh, showError]);

  const toggleBookmark = useCallback(async (type: BookmarkType, id: string) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const existing = current.bookmarks.find((item) => item[`${type}_id`] === id);
    const result = existing
      ? await db.from("lms_bookmarks").delete().eq("id", existing.id).eq("user_id", current.user.id).select("id")
      : await db.from("lms_bookmarks").insert({ user_id: current.user.id, course_id: null, lesson_id: null, subject_id: null, material_id: null, [`${type}_id`]: id }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, existing ? "Bookmark could not be removed." : "Bookmark could not be saved.");
    if (failure) { showError(failure); return false; }
    notify(existing ? "Removed from bookmarks" : "Saved to bookmarks");
    await refresh(); return true;
  }, [notify, refresh, showError]);

  const joinCourse = useCallback(async (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{8,16}$/.test(normalized)) { showError("Enter a valid 8–16 character course code."); return false; }
    const accountRequestId = accountRequest.current;
    const { data, error } = await db.rpc("lms_join_course", { p_join_code: normalized });
    if (accountRequest.current !== accountRequestId) return false;
    if (error) { showError(error.message); return false; }
    if (!data) { showError("Course could not be joined. Check the code and try again."); return false; }
    update({ courseTab: "learning" }); notify("Course joined"); await refresh(); return true;
  }, [notify, refresh, showError, update]);

  const toggleProgress = useCallback(async (courseId: string, lessonId: string) => {
    const current = stateRef.current;
    if (!current.user) return false;
    const accountRequestId = accountRequest.current;
    const completed = current.progress.some((item) => item.lesson_id === lessonId && item.completed);
    const result = await db.from("lms_progress").upsert({ student_id: current.user.id, lesson_id: lessonId, completed: !completed, completed_at: !completed ? new Date().toISOString() : null }, { onConflict: "student_id,lesson_id" }).select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Lesson progress could not be updated.");
    if (failure) { showError(failure); return false; }
    await refresh();
    if (accountRequest.current !== accountRequestId) return false;
    setModal({ type: "lesson-view", courseId, lessonId });
    return true;
  }, [refresh, showError]);

  const previewMaterial = useCallback(async (id: string) => {
    const material = stateRef.current.materials.find((item) => item.id === id);
    if (!material) return;
    const accountRequestId = accountRequest.current;
    try {
      const url = await signedMaterialUrl(material);
      if (accountRequest.current !== accountRequestId) return;
      if (!url) { showError("This material has no downloadable file."); return; }
      setModal({ type: "material-preview", materialId: id });
    } catch (error) {
      if (accountRequest.current === accountRequestId) showError(errorMessage(error));
    }
  }, [showError]);

  const downloadMaterial = useCallback(async (id: string) => {
    const material = stateRef.current.materials.find((item) => item.id === id);
    if (!material) return;
    const accountRequestId = accountRequest.current;
    try {
      const url = await signedMaterialUrl(material);
      if (accountRequest.current !== accountRequestId) return;
      if (!url) { showError("This material has no downloadable file."); return; }
      const anchor = document.createElement("a");
      anchor.href = url; anchor.target = "_blank"; anchor.rel = "noopener"; anchor.download = material.title || "material";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
    } catch (error) {
      if (accountRequest.current === accountRequestId) showError(errorMessage(error));
    }
  }, [showError]);

  const deleteMaterial = useCallback(async (id: string) => {
    const current = stateRef.current;
    const material = current.materials.find((item) => item.id === id);
    if (!current.user || !material || (!isAdmin(current) && material.uploaded_by !== current.user.id)) return false;
    if (!window.confirm("Delete this material? This cannot be undone.")) return false;
    const accountRequestId = accountRequest.current;
    let query = db.from("lms_materials").delete().eq("id", id);
    if (!isAdmin(current)) query = query.eq("uploaded_by", current.user.id);
    const result = await query.select("id");
    if (accountRequest.current !== accountRequestId) return false;
    const failure = mutationErrorMessage(result.error, result.data, "Material could not be deleted. It may no longer be available.");
    if (failure) { showError(failure); return false; }
    let storageFailed = false;
    if (material.storage_path) {
      const { data, error } = await db.storage.from("lms-materials").remove([material.storage_path]);
      storageFailed = Boolean(error) || !data?.length;
    }
    if (accountRequest.current !== accountRequestId) return false;
    await refresh();
    if (accountRequest.current !== accountRequestId) return false;
    if (storageFailed) {
      showError("Material record deleted, but its stored file could not be deleted.");
      return false;
    }
    notify("Material deleted"); return true;
  }, [notify, refresh, showError]);

  const markRead = useCallback(async (id: string) => {
    const current = stateRef.current;
    if (!current.user) return;
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("id", id).eq("user_id", current.user.id).select("id");
    if (accountRequest.current !== accountRequestId) return;
    const failure = mutationErrorMessage(result.error, result.data, "Notification could not be updated or is no longer available.");
    if (failure) { showError(failure); return; }
    await refresh();
  }, [refresh, showError]);
  const markAllRead = useCallback(async () => {
    const current = stateRef.current;
    if (!current.user) return;
    if (!current.notifications.some((item) => !item.read_at)) { notify("No unread notifications"); return; }
    const accountRequestId = accountRequest.current;
    const result = await db.from("lms_notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("user_id", current.user.id).is("read_at", null).select("id");
    if (accountRequest.current !== accountRequestId) return;
    const failure = mutationErrorMessage(result.error, result.data, "Notifications could not be updated. Refresh and try again.");
    if (failure) { showError(failure); return; }
    await refresh();
    if (accountRequest.current !== accountRequestId) return;
    notify("All notifications marked as read");
  }, [notify, refresh, showError]);

  const copyDiagnostics = useCallback(async () => {
    const current = stateRef.current;
    const accountRequestId = accountRequest.current;
    const summary = [
      "LearnSpace diagnostic summary", `Page: ${current.view}`, `Time: ${new Date().toISOString()}`, `Signed in: ${current.user ? "yes" : "no"}`,
      `Role: ${current.profile?.role || "unknown"}`, `Courses loaded: ${current.courses.length}`, `Materials loaded: ${current.materials.length}`,
      `Load errors: ${current.loadErrors.length ? current.loadErrors.map((error) => `${error.code || "error"}: ${error.message}`).join(" | ") : "none"}`
    ].join("\n");
    try { await navigator.clipboard.writeText(summary); }
    catch {
      const textarea = document.createElement("textarea"); textarea.value = summary; document.body.appendChild(textarea); textarea.select(); document.execCommand("copy"); textarea.remove();
    }
    if (accountRequest.current !== accountRequestId) return;
    notify("Diagnostic summary copied");
  }, [notify]);

  const viewSubjectMaterials = useCallback((subjectId: string) => {
    const current = stateRef.current;
    const subject = current.subjects.find((item) => item.id === subjectId);
    if (!subject) return;
    update({ materialCourse: subject.course_id, materialSearch: subject.title, view: "materials", sidebarOpen: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [update]);

  const chooseSearch = useCallback((item: SearchItem) => {
    rememberSearch(stateRef.current.searchQuery);
    setSearchOpen(false);
    if (item.action === "open-course") update({ selectedCourse: item.id, view: "course" });
    else if (item.action === "open-lesson" && item.courseId) setModal({ type: "lesson-view", courseId: item.courseId, lessonId: item.id });
    else if (item.action === "view-subject-materials") viewSubjectMaterials(item.id);
    else if (item.action === "preview-material") void previewMaterial(item.id);
    else if (item.action === "review-activity") { update({ view: "activities" }); setModal({ type: "review", activityId: item.id }); }
    else if (item.action === "submit-activity") { update({ view: "activities" }); setModal({ type: "submission", activityId: item.id }); }
  }, [previewMaterial, rememberSearch, setSearchOpen, update, viewSubjectMaterials]);

  const value = useMemo<WorkspaceContextValue>(() => ({
    state, booting, modal, searchOpen, toast, update, navigate, openAuth, openModal, closeModal, setSearchOpen, rememberSearch, chooseSearch,
    signIn, signUp, signOut, refresh, saveCourse, saveSubject, saveLesson, saveMaterial, saveActivity, saveSubmission, saveGrade, saveAnnouncement, saveEvent,
    saveProfile, setUserRole, toggleBookmark, joinCourse, toggleProgress, previewMaterial, downloadMaterial, deleteMaterial, markRead, markAllRead, copyDiagnostics,
    showError, notify, viewSubjectMaterials
  }), [state, booting, modal, searchOpen, toast, update, navigate, openAuth, openModal, closeModal, setSearchOpen, rememberSearch, chooseSearch, signIn, signUp, signOut, refresh, saveCourse, saveSubject, saveLesson, saveMaterial, saveActivity, saveSubmission, saveGrade, saveAnnouncement, saveEvent, saveProfile, setUserRole, toggleBookmark, joinCourse, toggleProgress, previewMaterial, downloadMaterial, deleteMaterial, markRead, markAllRead, copyDiagnostics, showError, notify, viewSubjectMaterials]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return context;
}

export function currentUserName(state: WorkspaceState): string {
  return displayName(state.profile?.full_name, state.user?.email);
}

export function loadErrorText(errors: LoadError[]): string {
  return errors[0]?.message || "Unknown error";
}

export function courseLabel(course?: Course): string {
  return course?.title || "Course";
}

export function profileRole(profile?: Profile | null): Role {
  return profile?.role || "student";
}

export function newId(): string { return uid(); }
