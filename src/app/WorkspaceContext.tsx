import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { db } from "../lib/supabase";
import {
  displayName,
  evaluatePasswordStrength,
  isValidEmail,
  readRecentLessons,
  readRecentSearches,
  recordRecentLesson,
  rememberRecentSearches,
  safeExternalUrl,
  uid,
} from "../lib/format";
import {
  activityById,
  canAccessSubject,
  canManageSubject,
  isBookmarked,
  mutationErrorMessage,
  submissionFor,
} from "../domain/lms";
import { fetchAvailableCatalogCourses, loadWorkspaceData } from "../services/workspace";
import {
  extractMaterialText,
  materialTypeFor,
  signedMaterialUrl,
  uploadStorageFile,
} from "../services/materials";
import {
  checkAuthRateLimit,
  enrollViaBackend,
  setLessonProgressViaBackend,
  submitContentReportViaBackend,
  syncRemindersViaBackend,
} from "../services/api";
import type {
  AuthMode,
  BookmarkType,
  CatalogCourse,
  ContentIssueCategory,
  Course,
  SearchItem,
  User,
  View,
  WorkspaceState,
} from "../domain/types";

export type ModalState =
  | { type: "auth"; notice?: string }
  | { type: "subject-record"; id?: string }
  | { type: "catalog" }
  | { type: "topic"; id?: string; courseId?: string }
  | { type: "lesson"; courseId: string; lessonId?: string }
  | { type: "material"; id?: string; courseId?: string }
  | { type: "activity"; id?: string; courseId?: string }
  | { type: "announcement"; id?: string; courseId?: string }
  | { type: "event"; id?: string }
  | { type: "submission"; activityId: string }
  | {
      type: "content-report";
      courseId: string;
      materialId?: string;
      lessonId?: string;
      targetTitle?: string;
    }
  | { type: "lesson-view"; courseId: string; lessonId: string }
  | { type: "material-preview"; materialId: string }
  | { type: "event-view"; eventId: string }
  | {
      type: "confirm";
      title: string;
      message: string;
      confirmLabel: string;
      danger?: boolean;
      onConfirm: () => Promise<void>;
    }
  | null;

export interface SubjectRecordInput {
  id?: string;
  title: string;
  description: string;
  category: string;
  level: string;
  university: string;
  department: string; // Stores Subject Code e.g. IT 302
  program: string;
  year_level: string;
  semester: string;
}

export interface TopicInput {
  id?: string;
  course_id: string;
  title: string;
  code: string;
  description: string;
  year_level: string;
  semester: string;
}

export interface LessonInput {
  id?: string;
  title: string;
  content: string;
  position: number;
  duration_minutes: number;
}

export interface MaterialInput {
  id?: string;
  course_id: string;
  subject_id: string;
  title: string;
  description: string;
  material_type: string;
  external_url: string;
  file: File | null;
}

export interface ActivityInput {
  id?: string;
  course_id: string;
  subject_id: string;
  title: string;
  description: string;
  activity_type?: string;
  due_at: string;
  max_points: number;
}

export interface AnnouncementInput {
  id?: string;
  course_id: string;
  title: string;
  content: string;
}

export interface EventInput {
  id?: string;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  course_id: string;
}

export interface ProfileInput {
  full_name: string;
  university: string;
  program: string;
  year_level: string;
  semester: string;
}

export interface SignUpInput {
  email: string;
  password: string;
  confirmPassword: string;
  fullName: string;
  university?: string;
  program?: string;
  yearLevel?: string;
  semester?: string;
}

interface ToastState {
  message: string;
  bad: boolean;
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  booting: boolean;
  authPageOpen: boolean;
  modal: ModalState;
  searchOpen: boolean;
  toast: ToastState | null;
  update: (patch: Partial<WorkspaceState>) => void;
  navigate: (view: View) => void;
  openAuth: (mode?: AuthMode, asFullPage?: boolean) => void;
  closeAuthPage: () => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  setSearchOpen: (open: boolean) => void;
  rememberSearch: (query: string) => void;
  chooseSearch: (item: SearchItem) => void;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUp: (
    input: SignUpInput,
  ) => Promise<{ status: "signed-in" | "confirm" | "error"; error?: string }>;
  resendVerification: (email: string) => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  saveSubjectRecord: (input: SubjectRecordInput) => Promise<boolean>;
  deleteSubjectRecord: (subjectId: string) => Promise<boolean>;
  saveTopic: (input: TopicInput) => Promise<boolean>;
  deleteTopic: (topicId: string) => Promise<boolean>;
  saveLesson: (subjectId: string, input: LessonInput) => Promise<boolean>;
  deleteLesson: (lessonId: string) => Promise<boolean>;
  saveMaterial: (input: MaterialInput) => Promise<boolean>;
  saveActivity: (input: ActivityInput) => Promise<boolean>;
  deleteActivity: (activityId: string) => Promise<boolean>;
  saveSubmission: (activityId: string, content: string) => Promise<boolean>;
  enrollInCourse: (courseId: string) => Promise<boolean>;
  unenrollFromCourse: (courseId: string) => Promise<boolean>;
  loadCatalogCourses: () => Promise<CatalogCourse[]>;
  submitContentReport: (input: {
    courseId: string;
    materialId?: string;
    lessonId?: string;
    issueCategory: ContentIssueCategory;
    description: string;
  }) => Promise<boolean>;
  syncReminders: () => Promise<void>;
  saveAnnouncement: (input: AnnouncementInput) => Promise<boolean>;
  deleteAnnouncement: (announcementId: string) => Promise<boolean>;
  saveEvent: (input: EventInput) => Promise<boolean>;
  deleteEvent: (eventId: string) => Promise<boolean>;
  saveProfile: (input: ProfileInput) => Promise<boolean>;
  toggleBookmark: (type: BookmarkType, id: string) => Promise<boolean>;
  toggleProgress: (subjectId: string, lessonId: string) => Promise<boolean>;
  openLessonView: (subjectId: string, lessonId: string) => void;
  previewMaterial: (id: string) => Promise<void>;
  downloadMaterial: (id: string) => Promise<void>;
  deleteMaterial: (id: string) => Promise<boolean>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  copyDiagnostics: () => Promise<void>;
  showError: (message: string) => void;
  notify: (message: string) => void;
  viewTopicMaterials: (topicId: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const VALID_VIEWS = new Set<View>([
  "dashboard",
  "subjects",
  "subject",
  "materials",
  "activities",
  "calendar",
  "notes",
  "progress",
  "bookmarks",
  "notifications",
  "profile",
  "help",
]);

function isAuthCallbackHash(hash: string): boolean {
  return (
    hash.includes("access_token=") ||
    hash.includes("refresh_token=") ||
    hash.includes("type=recovery") ||
    hash.includes("error=")
  );
}

function clearAuthCallbackUrl(): void {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  const hasCallbackHash = isAuthCallbackHash(hash || "");
  const params = new URLSearchParams(search || "");
  const hadAuthQuery =
    params.has("type") || params.has("code") || params.has("token_hash") || params.has("error");
  if (!hasCallbackHash && !hadAuthQuery) return;
  if (hadAuthQuery) {
    params.delete("type");
    params.delete("code");
    params.delete("token_hash");
    params.delete("error");
    params.delete("error_description");
  }
  const nextSearch = params.toString();
  const nextUrl = `${pathname}${nextSearch ? `?${nextSearch}` : ""}${hasCallbackHash ? "#dashboard" : hash || ""}`;
  window.history.replaceState(null, "", nextUrl);
}

function parseHashLocation(): { view: View; selectedCourse: string | null } | null {
  if (typeof window === "undefined") return null;
  const rawHash = window.location.hash || "";
  if (!rawHash || rawHash === "#" || isAuthCallbackHash(rawHash)) return null;
  const cleaned = rawHash.replace(/^#\/?/, "").trim();
  if (!cleaned) return null;
  if (cleaned.startsWith("subject/")) {
    const courseId = cleaned.slice("subject/".length).trim();
    return courseId ? { view: "subject", selectedCourse: courseId } : null;
  }
  if (VALID_VIEWS.has(cleaned as View)) {
    return {
      view: cleaned === "subject" ? "subjects" : (cleaned as View),
      selectedCourse: null,
    };
  }
  return null;
}

function formatHashForState(view: View, selectedCourse: string | null): string {
  if (view === "subject" && selectedCourse) {
    return `#subject/${selectedCourse}`;
  }
  return `#${view === "subject" ? "subjects" : view}`;
}

function initialState(): WorkspaceState {
  return {
    user: null,
    profile: null,
    courses: [],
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
    calendarDate: new Date(),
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
  };
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function friendlyMutationError(raw: string): string {
  const lower = raw.toLowerCase();
  if (
    lower.includes("only instructors and administrators") ||
    lower.includes("only administrators") ||
    lower.includes("row-level security")
  ) {
    return "Database security migration pending: run supabase/FINAL_EDUVANCE_SQL.sql in your Supabase SQL Editor.";
  }
  return raw;
}

function friendlyAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please verify your credentials and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email is not verified yet. Please check your inbox or resend the verification email.";
  }
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Sign in or use Forgot Password.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many attempts. Please wait a moment before trying again.";
  }
  return rawMessage;
}

function generateInternalCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "EDU";
  for (let i = 0; i < 7; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

async function logActivity(
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  courseId: string | null = null,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.from("lms_activity_logs").insert({
      actor_id: actorId,
      course_id: courseId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
    });
  } catch {
    // Non-blocking audit log
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(initialState);
  const stateRef = useRef(state);
  const [booting, setBooting] = useState(true);
  const [authPageOpen, setAuthPageOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [searchOpen, setSearchOpenState] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspaceRequest = useRef(0);
  const authRequest = useRef(0);
  const accountRequest = useRef(0);
  const signOutEpochRef = useRef(0);
  const authTransitioningRef = useRef(false);
  const explicitSignOutRef = useRef(false);
  const lastExplicitSignInAtRef = useRef(0);
  const lastSessionRef = useRef<Session | null>(null);
  const syncedRemindersForUser = useRef<string | null>(null);

  const update = useCallback(
    (patch: Partial<WorkspaceState>, options?: { skipHashSync?: boolean }) => {
      const next = { ...stateRef.current, ...patch };
      stateRef.current = next;
      if (
        !options?.skipHashSync &&
        typeof window !== "undefined" &&
        next.user &&
        (patch.view !== undefined || patch.selectedCourse !== undefined) &&
        !isAuthCallbackHash(window.location.hash || "")
      ) {
        const targetHash = formatHashForState(next.view, next.selectedCourse);
        if (window.location.hash !== targetHash) {
          window.history.pushState(null, "", targetHash);
        }
      }
      setState(next);
    },
    [],
  );

  const notify = useCallback((message: string, bad = false) => {
    setToast({ message, bad });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const showError = useCallback(
    (message: string) => notify(friendlyMutationError(message), true),
    [notify],
  );

  const closeModal = useCallback(() => {
    setModal(null);
    update({ selectedLesson: null });
  }, [update]);

  const refresh = useCallback(async () => {
    const current = stateRef.current;
    if (!current.user) return;
    const userSnapshot = current.user;
    const requestId = ++workspaceRequest.current;
    update({ loading: true, loadErrors: [] });
    try {
      const snapshot = await loadWorkspaceData(userSnapshot);
      if (
        stateRef.current.user?.id !== userSnapshot.id ||
        workspaceRequest.current !== requestId
      ) {
        return;
      }
      update({
        ...snapshot,
        loading: false,
      });
      if (syncedRemindersForUser.current !== userSnapshot.id) {
        syncedRemindersForUser.current = userSnapshot.id;
        void syncRemindersViaBackend().then(async (created) => {
          if (created > 0 && stateRef.current.user?.id === userSnapshot.id) {
            const updatedSnap = await loadWorkspaceData(userSnapshot);
            if (stateRef.current.user?.id === userSnapshot.id) {
              update({ notifications: updatedSnap.notifications });
            }
          }
        });
      }
    } catch (error) {
      if (
        stateRef.current.user?.id !== userSnapshot.id ||
        workspaceRequest.current !== requestId
      ) {
        return;
      }
      update({ loading: false, loadErrors: [{ message: errorMessage(error) }] });
    }
  }, [update]);

  const adoptUser = useCallback(
    (user: User, isRecovery = false) => {
      workspaceRequest.current += 1;
      accountRequest.current += 1;
      syncedRemindersForUser.current = null;
      const hashLoc = isRecovery ? null : parseHashLocation();
      const next: WorkspaceState = {
        ...initialState(),
        user,
        recentSearches: readRecentSearches(user.id),
        recentLessons: readRecentLessons(user.id),
        authMode: isRecovery ? "recovery" : "signin",
        view: hashLoc?.view || "dashboard",
        selectedCourse: hashLoc?.selectedCourse || null,
        loading: true,
      };
      stateRef.current = next;
      setState(next);
      setBooting(false);
      if (isRecovery) {
        setAuthPageOpen(true);
      } else {
        setAuthPageOpen(false);
        setModal(null);
      }
      setSearchOpenState(false);
      void refresh();
    },
    [refresh],
  );

  const resetWorkspace = useCallback((closeAuth = false) => {
    workspaceRequest.current += 1;
    accountRequest.current += 1;
    signOutEpochRef.current += 1;
    lastSessionRef.current = null;
    const next = { ...initialState(), recentSearches: readRecentSearches() };
    stateRef.current = next;
    setState(next);
    if (closeAuth) {
      setAuthPageOpen(false);
    }
    setModal(null);
    setSearchOpenState(false);
    setBooting(false);
  }, []);

  useEffect(() => {
    let active = true;
    const requestId = ++authRequest.current;
    localStorage.removeItem("learnspace.recentSearches");

    const onHashChange = () => {
      if (!stateRef.current.user) return;
      const parsed = parseHashLocation();
      if (!parsed) return;
      if (
        stateRef.current.view !== parsed.view ||
        stateRef.current.selectedCourse !== parsed.selectedCourse
      ) {
        update(
          {
            view: parsed.view,
            selectedCourse: parsed.selectedCourse,
            sidebarOpen: false,
          },
          { skipHashSync: true },
        );
      }
    };
    window.addEventListener("hashchange", onHashChange);

    db.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || authRequest.current !== requestId || authTransitioningRef.current) {
          return;
        }
        if (data.session?.user) {
          lastSessionRef.current = data.session;
          const hashIndicatesRecovery =
            window.location.hash.includes("type=recovery") ||
            window.location.search.includes("type=recovery");

          if (stateRef.current.user?.id === data.session.user.id) {
            update({ user: data.session.user });
            setBooting(false);
          } else {
            adoptUser(data.session.user, hashIndicatesRecovery);
          }
          if (!hashIndicatesRecovery && isAuthCallbackHash(window.location.hash || "")) {
            clearAuthCallbackUrl();
          }
          return;
        }
        if (!error && !stateRef.current.user) {
          resetWorkspace(false);
        } else {
          setBooting(false);
        }
      })
      .catch(() => {
        if (!active || authRequest.current !== requestId || authTransitioningRef.current) {
          return;
        }
        if (!stateRef.current.user) {
          resetWorkspace(false);
        } else {
          setBooting(false);
        }
      });

    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      authRequest.current += 1;
      if (event === "PASSWORD_RECOVERY" && session?.user) {
        explicitSignOutRef.current = false;
        lastSessionRef.current = session;
        adoptUser(session.user, true);
        return;
      }
      if (session?.user) {
        explicitSignOutRef.current = false;
        lastSessionRef.current = session;
        if (stateRef.current.user?.id !== session.user.id) {
          adoptUser(session.user, false);
        } else {
          const next = { ...stateRef.current, user: session.user };
          stateRef.current = next;
          setState(next);
          setBooting(false);
          if (event === "USER_UPDATED") void refresh();
        }
        if (isAuthCallbackHash(window.location.hash || "")) {
          clearAuthCallbackUrl();
        }
        return;
      }

      if (authTransitioningRef.current) {
        return;
      }

      if (event === "SIGNED_OUT") {
        if (explicitSignOutRef.current) {
          explicitSignOutRef.current = false;
          resetWorkspace(true);
          return;
        }
        if (!stateRef.current.user) {
          resetWorkspace(false);
          return;
        }
        const expectedUserId = stateRef.current.user.id;
        void (async () => {
          try {
            const { data } = await db.auth.getSession();
            if (!active || authTransitioningRef.current || explicitSignOutRef.current) return;
            if (data.session?.user) {
              lastSessionRef.current = data.session;
              return;
            }
            const recentLogin = Date.now() - lastExplicitSignInAtRef.current < 10000;
            const cached = lastSessionRef.current;
            if (
              recentLogin &&
              cached &&
              cached.user?.id === expectedUserId &&
              cached.access_token &&
              cached.refresh_token
            ) {
              const restored = await db.auth.setSession({
                access_token: cached.access_token,
                refresh_token: cached.refresh_token,
              });
              if (restored.data.session?.user) {
                lastSessionRef.current = restored.data.session;
                return;
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 150));
            if (!active || authTransitioningRef.current || explicitSignOutRef.current) return;
            const recheck = await db.auth.getSession();
            if (!recheck.data.session?.user && stateRef.current.user?.id === expectedUserId) {
              resetWorkspace(true);
            }
          } catch {
            // Keep active session intact on transient storage/network errors
          }
        })();
        return;
      }

      if (event === "INITIAL_SESSION" && !stateRef.current.user) {
        resetWorkspace(false);
      } else {
        setBooting(false);
      }
    });

    return () => {
      active = false;
      window.removeEventListener("hashchange", onHashChange);
      subscription.unsubscribe();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [adoptUser, refresh, resetWorkspace, update]);

  const navigate = useCallback(
    (view: View) => {
      update({
        view,
        selectedCourse: null,
        sidebarOpen: false,
        ...(view === "subjects" ? { subjectSearch: "" } : {}),
        ...(view === "materials"
          ? { materialCourse: "all", materialType: "all", materialSearch: "" }
          : {}),
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [update],
  );

  const openAuth = useCallback(
    (mode: AuthMode = "signin", asFullPage = true) => {
      update({ authMode: mode });
      if (asFullPage) {
        setAuthPageOpen(true);
        setModal(null);
      } else {
        setModal({ type: "auth" });
      }
    },
    [update],
  );

  const closeAuthPage = useCallback(() => {
    setAuthPageOpen(false);
  }, []);

  const openModal = useCallback((next: ModalState) => setModal(next), []);

  const setSearchOpen = useCallback(
    (open: boolean) => {
      setSearchOpenState(open);
      if (!open) update({ searchQuery: "", searchResults: [], searchIndex: 0 });
    },
    [update],
  );

  const rememberSearch = useCallback(
    (query: string) => {
      const current = stateRef.current;
      update({
        recentSearches: rememberRecentSearches(
          current.user?.id,
          query,
          current.recentSearches,
        ),
      });
    },
    [update],
  );

  const signIn = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      const trimmedEmail = email.trim().toLowerCase();
      if (!isValidEmail(trimmedEmail)) {
        return { ok: false, error: "Enter a valid email address." };
      }
      if (!password) {
        return { ok: false, error: "Enter your password." };
      }
      const gate = await checkAuthRateLimit("signin", trimmedEmail, "attempt");
      if (!gate.allowed) {
        return {
          ok: false,
          error: gate.error || "Too many sign-in attempts. Please wait a moment.",
        };
      }
      authRequest.current += 1;
      authTransitioningRef.current = true;
      explicitSignOutRef.current = false;
      try {
        // Ensure initial session recovery finishes before signing in so an old expired
        // refresh token cleanup cannot fire SIGNED_OUT after the new login completes.
        await db.auth.getSession().catch(() => null);
        const signOutEpoch = signOutEpochRef.current;

        const { data, error } = await db.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signOutEpochRef.current !== signOutEpoch) {
          return { ok: false, error: "Session changed during sign-in. Please try again." };
        }
        if (error) {
          return { ok: false, error: friendlyAuthError(error.message) };
        }
        if (!data.user || !data.session) {
          return {
            ok: false,
            error: "Could not start your login session. Please try again.",
          };
        }
        lastExplicitSignInAtRef.current = Date.now();
        lastSessionRef.current = data.session;
        void checkAuthRateLimit("signin", trimmedEmail, "reset");
        if (stateRef.current.user?.id === data.user.id) {
          const next = { ...stateRef.current, user: data.user };
          stateRef.current = next;
          setState(next);
          setBooting(false);
          setAuthPageOpen(false);
          setModal(null);
          if (!stateRef.current.loading) {
            void refresh();
          }
        } else {
          adoptUser(data.user);
        }
        clearAuthCallbackUrl();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(errorMessage(err)) };
      } finally {
        authTransitioningRef.current = false;
      }
    },
    [adoptUser, refresh],
  );

  const signUp = useCallback(
    async (
      input: SignUpInput,
    ): Promise<{ status: "signed-in" | "confirm" | "error"; error?: string }> => {
      const trimmedEmail = input.email.trim().toLowerCase();
      const trimmedName = input.fullName.trim();
      if (!trimmedName || trimmedName.length < 2) {
        return { status: "error", error: "Please enter your full name." };
      }
      if (!isValidEmail(trimmedEmail)) {
        return { status: "error", error: "Please enter a valid email address." };
      }
      const strength = evaluatePasswordStrength(input.password);
      if (!strength.valid) {
        return {
          status: "error",
          error:
            "Password must be at least 8 characters and include uppercase, lowercase, and a number.",
        };
      }
      if (input.password !== input.confirmPassword) {
        return { status: "error", error: "Passwords do not match." };
      }

      const gate = await checkAuthRateLimit("signup", trimmedEmail, "attempt");
      if (!gate.allowed) {
        return {
          status: "error",
          error: gate.error || "Too many registration attempts. Please wait a moment.",
        };
      }

      authRequest.current += 1;
      authTransitioningRef.current = true;
      explicitSignOutRef.current = false;
      try {
        await db.auth.getSession().catch(() => null);
        const signOutEpoch = signOutEpochRef.current;

        const { data, error } = await db.auth.signUp({
          email: trimmedEmail,
          password: input.password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              full_name: trimmedName,
              university: input.university?.trim() || "Quezon City University",
              program: input.program?.trim() || "",
              year_level: input.yearLevel || "",
              semester: input.semester || "",
            },
          },
        });
        if (signOutEpochRef.current !== signOutEpoch) {
          return { status: "error", error: "Authentication state changed. Please try again." };
        }
        if (error) {
          return { status: "error", error: friendlyAuthError(error.message) };
        }

        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          return {
            status: "error",
            error:
              "An account with this email already exists. Please sign in or use Forgot Password.",
          };
        }

        if (!data.session) {
          return { status: "confirm" };
        }

        lastExplicitSignInAtRef.current = Date.now();
        lastSessionRef.current = data.session;
        if (data.user && stateRef.current.user?.id !== data.user.id) {
          adoptUser(data.user);
        }
        return { status: "signed-in" };
      } catch (err) {
        return { status: "error", error: friendlyAuthError(errorMessage(err)) };
      } finally {
        authTransitioningRef.current = false;
      }
    },
    [adoptUser],
  );

  const resendVerification = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmedEmail = email.trim().toLowerCase();
      if (!isValidEmail(trimmedEmail)) {
        return { ok: false, error: "Enter a valid email address first." };
      }
      const gate = await checkAuthRateLimit("resend", trimmedEmail, "attempt");
      if (!gate.allowed) {
        return {
          ok: false,
          error: gate.error || "Too many resend requests. Please wait a moment.",
        };
      }
      try {
        const { error } = await db.auth.resend({
          type: "signup",
          email: trimmedEmail,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) return { ok: false, error: friendlyAuthError(error.message) };
        notify("Verification email sent. Please check your inbox and spam folder.");
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(errorMessage(err)) };
      }
    },
    [notify],
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmedEmail = email.trim().toLowerCase();
      if (!isValidEmail(trimmedEmail)) {
        return { ok: false, error: "Enter your registered email address." };
      }
      const gate = await checkAuthRateLimit("forgot", trimmedEmail, "attempt");
      if (!gate.allowed) {
        return {
          ok: false,
          error: gate.error || "Too many password reset requests. Please wait a moment.",
        };
      }
      try {
        const { error } = await db.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: window.location.origin,
        });
        if (error) return { ok: false, error: friendlyAuthError(error.message) };
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(errorMessage(err)) };
      }
    },
    [],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      const strength = evaluatePasswordStrength(newPassword);
      if (!strength.valid) {
        return {
          ok: false,
          error:
            "Password must be at least 8 characters and include uppercase, lowercase, and a number.",
        };
      }
      try {
        const { error } = await db.auth.updateUser({ password: newPassword });
        if (error) return { ok: false, error: friendlyAuthError(error.message) };
        clearAuthCallbackUrl();
        setAuthPageOpen(false);
        update({ authMode: "signin" });
        notify("Password updated successfully.");
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(errorMessage(err)) };
      }
    },
    [notify, update],
  );

  const signOut = useCallback(async () => {
    explicitSignOutRef.current = true;
    lastExplicitSignInAtRef.current = 0;
    resetWorkspace(true);
    const signOutEpoch = signOutEpochRef.current;
    try {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (signOutEpochRef.current !== signOutEpoch) return;
      if (error) {
        showError(`Signed out locally, but Supabase reported: ${error.message}`);
      }
    } catch (error) {
      if (signOutEpochRef.current !== signOutEpoch) return;
      showError(`Signed out locally, but Supabase reported: ${errorMessage(error)}`);
    }
  }, [resetWorkspace, showError]);

  // --- SUBJECT MANAGEMENT (STUDENT-OWNED) ---
  const saveSubjectRecord = useCallback(
    async (input: SubjectRecordInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (input.id && !canManageSubject(current, input.id)) {
        showError("You can only edit subjects you created.");
        return false;
      }
      if (!input.title.trim()) {
        showError("Enter a subject title.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const internalCode = generateInternalCode();
      const payload = {
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim() || "Major Subject",
        level: input.level || "Core",
        university:
          input.university.trim() ||
          current.profile?.university ||
          "Quezon City University",
        department: input.department.trim(),
        program: input.program.trim() || current.profile?.program || "",
        year_level: input.year_level || current.profile?.year_level || "",
        semester: input.semester || current.profile?.semester || "",
        is_published: false,
        ...(input.id ? {} : { join_code: internalCode }),
      };

      const result = input.id
        ? await db
            .from("lms_courses")
            .update(payload)
            .eq("id", input.id)
            .eq("instructor_id", current.user.id)
            .select("id")
        : await db
            .from("lms_courses")
            .insert({ ...payload, instructor_id: current.user.id })
            .select("id");

      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id
          ? "Subject could not be updated."
          : "Subject could not be added.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      const savedId = result.data?.[0]?.id || input.id || null;

      await logActivity(
        current.user.id,
        input.id ? "updated_subject" : "created_subject",
        "subject",
        savedId,
        savedId,
        { title: payload.title },
      );
      closeModal();
      notify(input.id ? "Subject updated" : "Subject added to My Subjects");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteSubjectRecord = useCallback(
    async (subjectId: string) => {
      const current = stateRef.current;
      if (!current.user || !canManageSubject(current, subjectId)) {
        showError("You can only remove subjects you created.");
        return false;
      }
      const storagePathsToRemove = current.materials
        .filter((m) => m.course_id === subjectId && m.uploaded_by === current.user?.id && m.storage_path)
        .map((m) => m.storage_path as string);
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_courses")
        .delete()
        .eq("id", subjectId)
        .eq("instructor_id", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Subject could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      if (storagePathsToRemove.length > 0) {
        try {
          await db.storage.from("lms-materials").remove(storagePathsToRemove);
        } catch {
          // Non-blocking storage cleanup
        }
      }
      await logActivity(current.user.id, "deleted_subject", "subject", subjectId);
      if (stateRef.current.selectedCourse === subjectId) {
        update({ selectedCourse: null, view: "subjects" });
      }
      notify("Subject removed");
      await refresh();
      return true;
    },
    [notify, refresh, showError, update],
  );

  // --- MODULE / TOPIC FOLDER MANAGEMENT ---
  const saveTopic = useCallback(
    async (input: TopicInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (!input.course_id || !input.title.trim()) {
        showError("Select a subject and enter a topic title.");
        return false;
      }
      if (!canAccessSubject(current, input.course_id)) {
        showError("Add the subject first before adding a topic module.");
        return false;
      }
      const existing = input.id
        ? current.subjects.find((item) => item.id === input.id)
        : undefined;
      if (input.id && (!existing || existing.created_by !== current.user.id)) {
        showError("You can only edit topic modules you created.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const payload = {
        course_id: input.course_id,
        title: input.title.trim(),
        code: input.code.trim() || null,
        description: input.description.trim(),
        year_level: input.year_level,
        semester: input.semester,
      };
      const result = input.id
        ? await db
            .from("lms_subjects")
            .update(payload)
            .eq("id", input.id)
            .eq("created_by", current.user.id)
            .select("id")
        : await db
            .from("lms_subjects")
            .insert({
              ...payload,
              position:
                current.subjects.filter((item) => item.course_id === input.course_id)
                  .length + 1,
              created_by: current.user.id,
              is_personal: true,
            })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      if (result.error?.code === "23505") {
        showError("A module with that code already exists in this subject.");
        return false;
      }
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id
          ? "Topic module could not be updated."
          : "Topic module could not be saved.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      closeModal();
      notify(input.id ? "Topic module updated" : "Topic module added");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteTopic = useCallback(
    async (topicId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_subjects")
        .delete()
        .eq("id", topicId)
        .eq("created_by", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Topic module could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify("Topic module removed");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- LESSON MANAGEMENT ---
  const saveLesson = useCallback(
    async (subjectId: string, input: LessonInput) => {
      const current = stateRef.current;
      if (!current.user || !canManageSubject(current, subjectId)) {
        showError("You can manage lessons inside subjects you created.");
        return false;
      }
      if (!input.title.trim() || !input.content.trim()) {
        showError("Enter both lesson title and notes/content.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const payload = {
        title: input.title.trim(),
        content: input.content.trim(),
        position: Math.max(1, Number(input.position) || 1),
        duration_minutes: Math.max(0, Number(input.duration_minutes) || 0),
      };
      const result = input.id
        ? await db
            .from("lms_lessons")
            .update(payload)
            .eq("id", input.id)
            .select("id")
        : await db
            .from("lms_lessons")
            .insert({ ...payload, course_id: subjectId })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id ? "Lesson could not be updated." : "Lesson could not be saved.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      await logActivity(
        current.user.id,
        input.id ? "updated_lesson" : "created_lesson",
        "lesson",
        result.data?.[0]?.id || input.id || null,
        subjectId,
        { title: payload.title },
      );
      closeModal();
      notify(input.id ? "Lesson updated" : "Lesson added");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteLesson = useCallback(
    async (lessonId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_lessons")
        .delete()
        .eq("id", lessonId)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Lesson could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify("Lesson deleted");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- STUDY MATERIAL MANAGEMENT ---
  const saveMaterial = useCallback(
    async (input: MaterialInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const existing = input.id
        ? current.materials.find((item) => item.id === input.id)
        : undefined;
      if (input.id && (!existing || existing.uploaded_by !== current.user.id)) {
        showError("You can only edit study materials you uploaded.");
        return false;
      }
      if (!input.course_id) {
        showError("Select a subject first.");
        return false;
      }
      if (!input.title.trim()) {
        showError("Enter a title for this study material.");
        return false;
      }
      if (!canAccessSubject(current, input.course_id)) {
        showError("Add or open a valid subject before uploading materials.");
        return false;
      }
      const externalUrl = input.external_url.trim()
        ? safeExternalUrl(input.external_url)
        : null;
      if (input.external_url.trim() && !externalUrl) {
        showError("External URL must start with http:// or https://.");
        return false;
      }
      const hasNewFile = Boolean(input.file?.name);
      const retainedStoragePath = !hasNewFile ? existing?.storage_path || null : null;
      if (!hasNewFile && !retainedStoragePath && !externalUrl) {
        showError("Attach a file or enter an external link.");
        return false;
      }

      const accountRequestId = accountRequest.current;
      let uploadedPath: string | null = null;

      try {
        if (hasNewFile) {
          uploadedPath = await uploadStorageFile(
            input.file,
            input.course_id,
            current.user.id,
          );
          if (accountRequest.current !== accountRequestId) return false;
        }
        const extractedText = hasNewFile
          ? await extractMaterialText(input.file)
          : undefined;
        if (accountRequest.current !== accountRequestId) return false;

        const nextStoragePath = hasNewFile ? uploadedPath : retainedStoragePath;
        const nextContentText = hasNewFile
          ? extractedText || null
          : existing?.content_text ?? null;
        const nextType = hasNewFile
          ? materialTypeFor(input.file, input.material_type)
          : input.material_type || existing?.material_type || "other";

        const payload = {
          course_id: input.course_id,
          subject_id: input.subject_id || null,
          title: input.title.trim(),
          description: input.description.trim(),
          material_type: nextType,
          storage_path: nextStoragePath,
          external_url: externalUrl,
          content_text: nextContentText,
        };

        const result = input.id
          ? await db
              .from("lms_materials")
              .update(payload)
              .eq("id", input.id)
              .eq("uploaded_by", current.user.id)
              .select("id")
          : await db
              .from("lms_materials")
              .insert({
                ...payload,
                uploaded_by: current.user.id,
                is_personal: true,
              })
              .select("id");

        if (accountRequest.current !== accountRequestId) return false;
        const failure = mutationErrorMessage(
          result.error,
          result.data,
          input.id ? "Material could not be updated." : "Material could not be saved.",
        );
        if (failure) {
          if (uploadedPath) {
            await db.storage.from("lms-materials").remove([uploadedPath]);
          }
          showError(failure);
          return false;
        }
        if (hasNewFile && existing?.storage_path && existing.storage_path !== uploadedPath) {
          await db.storage.from("lms-materials").remove([existing.storage_path]);
        }
        await logActivity(
          current.user.id,
          input.id ? "updated_material" : "uploaded_material",
          "material",
          result.data?.[0]?.id || input.id || null,
          input.course_id,
          { title: input.title.trim() },
        );
        closeModal();
        notify(input.id ? "Study material updated" : "Study material uploaded");
        await refresh();
        return true;
      } catch (error) {
        if (uploadedPath) {
          await db.storage.from("lms-materials").remove([uploadedPath]);
        }
        if (accountRequest.current === accountRequestId) {
          showError(errorMessage(error));
        }
        return false;
      }
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteMaterial = useCallback(
    async (id: string) => {
      const current = stateRef.current;
      const material = current.materials.find((item) => item.id === id);
      if (!material || !current.user) return false;
      if (material.uploaded_by !== current.user.id) {
        showError("You can only delete materials you uploaded.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_materials")
        .delete()
        .eq("id", id)
        .eq("uploaded_by", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Material could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      if (material.storage_path) {
        await db.storage.from("lms-materials").remove([material.storage_path]);
      }
      notify("Material removed");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- ASSIGNMENTS & ACADEMICS MANAGEMENT ---
  const saveActivity = useCallback(
    async (input: ActivityInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (!input.course_id || !input.title.trim()) {
        showError("Select a subject and enter an assignment title.");
        return false;
      }
      if (!canManageSubject(current, input.course_id)) {
        showError("Select one of your subjects to add an assignment.");
        return false;
      }
      const dueAt = new Date(input.due_at);
      if (Number.isNaN(dueAt.getTime())) {
        showError("Choose a valid deadline.");
        return false;
      }
      const dueYear = dueAt.getUTCFullYear();
      if (dueYear < 2000 || dueYear > 2040) {
        showError("Deadline year must be between 2000 and 2040.");
        return false;
      }
      if (!Number.isFinite(input.max_points) || input.max_points <= 0 || input.max_points > 100000) {
        showError("Maximum score must be between 1 and 100,000.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const payload = {
        course_id: input.course_id,
        subject_id: input.subject_id || null,
        title: input.title.trim(),
        description: input.description.trim(),
        activity_type: input.activity_type || "assignment",
        due_at: dueAt.toISOString(),
        max_points: input.max_points,
        is_published: true,
      };
      const result = input.id
        ? await db
            .from("lms_activities")
            .update(payload)
            .eq("id", input.id)
            .select("id")
        : await db
            .from("lms_activities")
            .insert({ ...payload, created_by: current.user.id })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id
          ? "Assignment could not be updated."
          : "Assignment could not be created.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      await logActivity(
        current.user.id,
        input.id ? "updated_assignment" : "created_assignment",
        "activity",
        result.data?.[0]?.id || input.id || null,
        input.course_id,
        { title: payload.title },
      );
      closeModal();
      notify(input.id ? "Assignment updated" : "Assignment added");
      const currentUser = current.user;
      await refresh();
      void syncRemindersViaBackend().then(async (created) => {
        if (created > 0 && stateRef.current.user?.id === currentUser.id) {
          const updatedSnap = await loadWorkspaceData(currentUser);
          if (stateRef.current.user?.id === currentUser.id) {
            update({ notifications: updatedSnap.notifications });
          }
        }
      });
      return true;
    },
    [closeModal, notify, refresh, showError, update],
  );

  const deleteActivity = useCallback(
    async (activityId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_activities")
        .delete()
        .eq("id", activityId)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Assignment could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify("Assignment deleted");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- STUDENT WORK LOG SUBMISSION ---
  const saveSubmission = useCallback(
    async (activityId: string, content: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const activity = activityById(current, activityId);
      if (!activity || !canAccessSubject(current, activity.course_id)) {
        showError("Assignment not found in your subjects.");
        return false;
      }
      if (!content.trim()) {
        showError("Add completion notes, link, or solution before saving.");
        return false;
      }

      const existing = submissionFor(current, activityId);
      const accountRequestId = accountRequest.current;

      const patch = {
        content: content.trim(),
        status: "submitted",
        submitted_at: new Date().toISOString(),
      };

      const result = existing
        ? await db
            .from("lms_submissions")
            .update(patch)
            .eq("id", existing.id)
            .eq("student_id", current.user.id)
            .select("id")
        : await db
            .from("lms_submissions")
            .insert({
              activity_id: activityId,
              student_id: current.user.id,
              ...patch,
            })
            .select("id");

      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        existing
          ? "Work log could not be updated."
          : "Assignment completion could not be saved.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      await logActivity(
        current.user.id,
        existing ? "updated_submission" : "submitted_activity",
        "submission",
        result.data?.[0]?.id || existing?.id || null,
        activity.course_id,
        { activity: activity.title },
      );
      closeModal();
      notify(existing ? "Assignment log updated" : "Assignment marked submitted");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  // --- SELF-PACED CATALOG ENROLLMENT & ISSUE REPORTS ---
  const loadCatalogCourses = useCallback(async () => {
    try {
      return await fetchAvailableCatalogCourses();
    } catch (error) {
      showError(errorMessage(error));
      return [];
    }
  }, [showError]);

  const enrollInCourse = useCallback(
    async (courseId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      try {
        await enrollViaBackend(courseId);
        notify("Enrolled in preconfigured course");
        await refresh();
        return true;
      } catch (error) {
        showError(errorMessage(error));
        return false;
      }
    },
    [notify, refresh, showError],
  );

  const unenrollFromCourse = useCallback(
    async (courseId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_enrollments")
        .delete()
        .eq("course_id", courseId)
        .eq("student_id", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Could not unenroll from this course.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      await logActivity(current.user.id, "unenrolled_course", "course", courseId, courseId);
      if (stateRef.current.selectedCourse === courseId) {
        update({ selectedCourse: null, view: "subjects" });
      }
      notify("Unenrolled from course");
      await refresh();
      return true;
    },
    [notify, refresh, showError, update],
  );

  const submitContentReport = useCallback(
    async (input: {
      courseId: string;
      materialId?: string;
      lessonId?: string;
      issueCategory: ContentIssueCategory;
      description: string;
    }) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (!canAccessSubject(current, input.courseId)) {
        showError("You can only report materials inside subjects you are enrolled in.");
        return false;
      }
      if (input.description.trim().length < 10) {
        showError("Please provide at least 10 characters explaining the issue.");
        return false;
      }
      try {
        await submitContentReportViaBackend({
          reporterId: current.user.id,
          courseId: input.courseId,
          materialId: input.materialId,
          lessonId: input.lessonId,
          issueCategory: input.issueCategory,
          description: input.description,
        });
        closeModal();
        notify("Material issue report submitted for review");
        await refresh();
        return true;
      } catch (error) {
        showError(errorMessage(error));
        return false;
      }
    },
    [closeModal, notify, refresh, showError],
  );

  const syncReminders = useCallback(async () => {
    const current = stateRef.current;
    if (!current.user) return;
    const created = await syncRemindersViaBackend();
    if (created > 0) {
      notify(`${created} new deadline reminder${created === 1 ? "" : "s"} added`);
      await refresh();
    }
  }, [notify, refresh]);

  // --- SUBJECT NOTES (ANNOUNCEMENTS TABLE) ---
  const saveAnnouncement = useCallback(
    async (input: AnnouncementInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (!input.course_id || !input.title.trim() || !input.content.trim()) {
        showError("Select a subject and complete the note fields.");
        return false;
      }
      if (!canManageSubject(current, input.course_id)) {
        showError("Select one of your subjects to post a study note.");
        return false;
      }
      const existing = input.id
        ? current.announcements.find((item) => item.id === input.id)
        : undefined;
      if (input.id && (!existing || existing.created_by !== current.user.id)) {
        showError("You can only edit study notes you created.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const payload = {
        course_id: input.course_id,
        title: input.title.trim(),
        content: input.content.trim(),
      };
      const result = input.id
        ? await db
            .from("lms_announcements")
            .update(payload)
            .eq("id", input.id)
            .eq("created_by", current.user.id)
            .select("id")
        : await db
            .from("lms_announcements")
            .insert({
              ...payload,
              created_by: current.user.id,
            })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id ? "Study note could not be updated." : "Study note could not be saved.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      await logActivity(
        current.user.id,
        input.id ? "updated_study_note" : "added_study_note",
        "announcement",
        result.data?.[0]?.id || input.id || null,
        input.course_id,
        { title: input.title.trim() },
      );
      closeModal();
      notify(input.id ? "Study note updated" : "Study note saved");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteAnnouncement = useCallback(
    async (announcementId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_announcements")
        .delete()
        .eq("id", announcementId)
        .eq("created_by", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Study note could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify("Study note deleted");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- CALENDAR EVENTS ---
  const saveEvent = useCallback(
    async (input: EventInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const existing = input.id
        ? current.events.find((item) => item.id === input.id)
        : undefined;
      if (input.id && (!existing || existing.created_by !== current.user.id)) {
        showError("You can only edit calendar events you created.");
        return false;
      }
      const subjectId = input.course_id || null;
      const canAttachSubject = Boolean(subjectId && canManageSubject(current, subjectId));
      const startsAt = new Date(input.starts_at);
      const endsAt = input.ends_at ? new Date(input.ends_at) : null;
      if (Number.isNaN(startsAt.getTime())) {
        showError("Choose a valid start date and time.");
        return false;
      }
      if (endsAt && Number.isNaN(endsAt.getTime())) {
        showError("Choose a valid end date and time.");
        return false;
      }
      if (endsAt && endsAt < startsAt) {
        showError("End time must be after the start time.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const payload = {
        user_id: canAttachSubject ? null : current.user.id,
        course_id: canAttachSubject ? subjectId : null,
        title: input.title.trim(),
        description: input.description.trim(),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt ? endsAt.toISOString() : null,
      };
      const result = input.id
        ? await db
            .from("lms_calendar_events")
            .update(payload)
            .eq("id", input.id)
            .eq("created_by", current.user.id)
            .select("id")
        : await db
            .from("lms_calendar_events")
            .insert({
              ...payload,
              created_by: current.user.id,
            })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        input.id ? "Event could not be updated." : "Event could not be added.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      closeModal();
      notify(input.id ? "Calendar event updated" : "Calendar event added");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  const deleteEvent = useCallback(
    async (eventId: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const result = await db
        .from("lms_calendar_events")
        .delete()
        .eq("id", eventId)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Event could not be deleted.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      closeModal();
      notify("Event removed");
      await refresh();
      return true;
    },
    [closeModal, notify, refresh, showError],
  );

  // --- PROFILE / ONBOARDING ---
  const saveProfile = useCallback(
    async (input: ProfileInput) => {
      const current = stateRef.current;
      if (!current.user) return false;
      if (!input.full_name.trim()) {
        showError("Full name is required.");
        return false;
      }
      if (!input.program.trim()) {
        showError("Course / Degree program is required.");
        return false;
      }
      if (!input.year_level.trim()) {
        showError("Year level is required.");
        return false;
      }
      const accountRequestId = accountRequest.current;
      const profilePatch = {
        full_name: input.full_name.trim(),
        university: input.university.trim() || "Quezon City University",
        program: input.program.trim(),
        year_level: input.year_level.trim(),
        semester: input.semester.trim(),
      };
      let result = await db
        .from("lms_profiles")
        .update(profilePatch)
        .eq("id", current.user.id)
        .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      if (!result.error && (!result.data || result.data.length === 0)) {
        result = await db
          .from("lms_profiles")
          .insert({
            id: current.user.id,
            email: current.user.email ?? null,
            role: "student",
            ...profilePatch,
          })
          .select("id");
        if (accountRequest.current !== accountRequestId) return false;
      }
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Profile could not be updated.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify("Student profile saved");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  // --- BOOKMARKS, PROGRESS & LESSON ACCESS ---
  const toggleBookmark = useCallback(
    async (type: BookmarkType, id: string) => {
      const current = stateRef.current;
      if (!current.user) return false;
      const accountRequestId = accountRequest.current;
      const existing = current.bookmarks.find(
        (item) => item[`${type}_id`] === id,
      );
      const result = existing
        ? await db
            .from("lms_bookmarks")
            .delete()
            .eq("id", existing.id)
            .eq("user_id", current.user.id)
            .select("id")
        : await db
            .from("lms_bookmarks")
            .insert({
              user_id: current.user.id,
              course_id: null,
              lesson_id: null,
              subject_id: null,
              material_id: null,
              [`${type}_id`]: id,
            })
            .select("id");
      if (accountRequest.current !== accountRequestId) return false;
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        existing
          ? "Bookmark could not be removed."
          : "Bookmark could not be saved.",
      );
      if (failure) {
        showError(failure);
        return false;
      }
      notify(existing ? "Removed from bookmarks" : "Saved to bookmarks");
      await refresh();
      return true;
    },
    [notify, refresh, showError],
  );

  const toggleProgress = useCallback(
    async (subjectId: string, lessonId: string) => {
      const current = stateRef.current;
      if (!current.user || !canAccessSubject(current, subjectId)) {
        showError("You must open one of your subjects to update lesson progress.");
        return false;
      }
      const done = current.progress.some(
        (item) => item.lesson_id === lessonId && item.completed,
      );
      const accountRequestId = accountRequest.current;
      try {
        const rpcProgress = await setLessonProgressViaBackend(lessonId, !done);
        if (accountRequest.current !== accountRequestId) return false;
        if (!rpcProgress) {
          const result = await db
            .from("lms_progress")
            .upsert(
              {
                student_id: current.user.id,
                lesson_id: lessonId,
                completed: !done,
                completed_at: !done ? new Date().toISOString() : null,
              },
              { onConflict: "student_id,lesson_id" },
            )
            .select("lesson_id");
          const failure = mutationErrorMessage(
            result.error,
            result.data,
            "Lesson progress could not be updated.",
          );
          if (failure) {
            showError(failure);
            return false;
          }
        }
        notify(!done ? "Lesson marked complete" : "Lesson marked incomplete");
        await refresh();
        return true;
      } catch (error) {
        if (accountRequest.current === accountRequestId) {
          showError(errorMessage(error));
        }
        return false;
      }
    },
    [notify, refresh, showError],
  );

  const openLessonView = useCallback(
    (subjectId: string, lessonId: string) => {
      const current = stateRef.current;
      if (!canAccessSubject(current, subjectId)) {
        showError("Open one of your subjects to view its lessons.");
        return;
      }
      const nextRecent = recordRecentLesson(
        current.user?.id,
        subjectId,
        lessonId,
        current.recentLessons,
      );
      update({ recentLessons: nextRecent, selectedLesson: lessonId });
      setModal({ type: "lesson-view", courseId: subjectId, lessonId });
    },
    [showError, update],
  );

  const previewMaterial = useCallback(
    async (id: string) => {
      const current = stateRef.current;
      const material = current.materials.find((item) => item.id === id);
      if (!material || !canAccessSubject(current, material.course_id)) {
        showError("You do not have access to this study material.");
        return;
      }
      setModal({ type: "material-preview", materialId: id });
    },
    [showError],
  );

  const downloadMaterial = useCallback(
    async (id: string) => {
      const current = stateRef.current;
      const material = current.materials.find((item) => item.id === id);
      if (!material || !canAccessSubject(current, material.course_id)) {
        showError("You do not have access to this study material.");
        return;
      }
      try {
        const url = await signedMaterialUrl(material);
        if (!url) {
          showError("This material does not have a downloadable file.");
          return;
        }
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        if (material.storage_path) {
          anchor.download = material.title.replace(/[^a-zA-Z0-9._-]/g, "_") || "material";
        }
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } catch (error) {
        showError(errorMessage(error));
      }
    },
    [showError],
  );

  const markRead = useCallback(
    async (id: string) => {
      const current = stateRef.current;
      if (!current.user) return;
      const result = await db
        .from("lms_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", current.user.id)
        .select("id");
      const failure = mutationErrorMessage(
        result.error,
        result.data,
        "Notification could not be updated.",
      );
      if (failure) {
        showError(failure);
        return;
      }
      await refresh();
    },
    [refresh, showError],
  );

  const markAllRead = useCallback(async () => {
    const current = stateRef.current;
    if (!current.user) return;
    const { error } = await db
      .from("lms_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", current.user.id)
      .or("read_at.is.null,is_read.eq.false");
    if (error) {
      showError(error.message);
      return;
    }
    notify("All notifications marked as read");
    await refresh();
  }, [notify, refresh, showError]);

  const copyDiagnostics = useCallback(async () => {
    const current = stateRef.current;
    const summary = [
      "EduVance Diagnostic Summary",
      `View: ${current.view}`,
      `Course: ${current.profile?.program || "Unset"}`,
      `Year: ${current.profile?.year_level || "Unset"}`,
      `Subjects: ${current.courses.length}`,
      `Load errors: ${current.loadErrors.length ? current.loadErrors.map((e) => e.message).join("; ") : "none"}`,
      `Generated: ${new Date().toISOString()}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      notify("Diagnostic summary copied");
    } catch {
      showError("Clipboard permission denied.");
    }
  }, [notify, showError]);

  const viewTopicMaterials = useCallback(
    (topicId: string) => {
      const topic = stateRef.current.subjects.find(
        (item) => item.id === topicId,
      );
      if (!topic) return;
      update({
        materialCourse: topic.course_id,
        materialSearch: topic.title,
        view: "materials",
      });
    },
    [update],
  );

  const chooseSearch = useCallback(
    (item: SearchItem) => {
      setSearchOpen(false);
      if (stateRef.current.searchQuery.trim()) {
        rememberSearch(stateRef.current.searchQuery);
      }
      if (item.action === "open-subject") {
        update({ selectedCourse: item.id, view: "subject" });
      } else if (item.action === "open-lesson" && item.courseId) {
        update({ selectedCourse: item.courseId, view: "subject" });
        openLessonView(item.courseId, item.id);
      } else if (item.action === "view-topic-materials") {
        viewTopicMaterials(item.id);
      } else if (item.action === "preview-material") {
        void previewMaterial(item.id);
      } else if (item.action === "submit-activity") {
        setModal({ type: "submission", activityId: item.id });
      }
    },
    [
      openLessonView,
      previewMaterial,
      rememberSearch,
      setSearchOpen,
      update,
      viewTopicMaterials,
    ],
  );

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        booting,
        authPageOpen,
        modal,
        searchOpen,
        toast,
        update,
        navigate,
        openAuth,
        closeAuthPage,
        openModal,
        closeModal,
        setSearchOpen,
        rememberSearch,
        chooseSearch,
        signIn,
        signUp,
        resendVerification,
        requestPasswordReset,
        updatePassword,
        signOut,
        refresh,
        saveSubjectRecord,
        deleteSubjectRecord,
        saveTopic,
        deleteTopic,
        saveLesson,
        deleteLesson,
        saveMaterial,
        saveActivity,
        deleteActivity,
        saveSubmission,
        enrollInCourse,
        unenrollFromCourse,
        loadCatalogCourses,
        submitContentReport,
        syncReminders,
        saveAnnouncement,
        deleteAnnouncement,
        saveEvent,
        deleteEvent,
        saveProfile,
        toggleBookmark,
        toggleProgress,
        openLessonView,
        previewMaterial,
        downloadMaterial,
        deleteMaterial,
        markRead,
        markAllRead,
        copyDiagnostics,
        showError,
        notify,
        viewTopicMaterials,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return value;
}

export function currentUserName(state: WorkspaceState): string {
  return displayName(state.profile?.full_name, state.user?.email);
}

export function useSubjectList(): Course[] {
  return useWorkspace().state.courses;
}
