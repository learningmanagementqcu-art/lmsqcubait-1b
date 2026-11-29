const SUPABASE_URL = "https://xqvlghfofdwttlynlnrq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_R-2mXy1o9OunUAeCo3p5tw_YWb1mviA";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const state = {
  user: null,
  profile: null,
  profiles: [],
  courses: [],
  enrollments: [],
  subjects: [],
  materials: [],
  bookmarks: [],
  announcements: [],
  events: [],
  notifications: [],
  activities: [],
  submissions: [],
  progress: [],
  view: "dashboard",
  courseTab: "learning",
  courseSearch: "",
  courseCategory: "all",
  subjectCourse: "all",
  subjectSearch: "",
  materialCourse: "all",
  materialType: "all",
  materialSearch: "",
  activityFilter: "upcoming",
  calendarDate: new Date(),
  selectedCourse: null,
  selectedLesson: null,
  authMode: "signin",
  loading: true,
  loadErrors: [],
  searchQuery: "",
  searchType: "all",
  searchIndex: 0,
  searchResults: [],
  recentSearches: [],
  sidebarOpen: false
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const initials = (value) => String(value || "U").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
const displayName = () => state.profile?.full_name || state.user?.email?.split("@")[0] || "Student";
const isEnrolled = (courseId) => state.enrollments.some((item) => item.course_id === courseId);
const isInstructor = (courseId) => state.courses.some((course) => course.id === courseId && course.instructor_id === state.user?.id);
const ownsCourse = (courseId) => isInstructor(courseId);
const canManage = (courseId) => ownsCourse(courseId) || state.profile?.role === "admin";
const canCreateCourse = () => state.profile?.role === "instructor" || state.profile?.role === "admin";
const isAdmin = () => state.profile?.role === "admin";
const courseById = (id) => state.courses.find((course) => course.id === id);
const subjectById = (id) => state.subjects.find((subject) => subject.id === id);
const activityById = (id) => state.activities.find((activity) => activity.id === id);
const isSubmissionReviewer = () => state.profile?.role === "instructor" || isAdmin();
const activitySubmissions = (activityId) => state.submissions.filter((submission) => submission.activity_id === activityId);

const icons = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  courses: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  subjects: '<path d="M9 3h6l1 2h3a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3z"/><path d="M8 11h8M8 15h6"/>',
  materials: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
  activities: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  announcements: '<path d="m3 11 18-5v12L3 14z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  progress: '<path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 5-7"/>',
  bookmarks: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  notifications: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  profile: '<circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  back: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M8.2 13.4 7 22l5-3 5 3-1.2-8.6"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 16v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5"/><path d="M4 20h16"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  spark: '<path d="m12 3 1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>'
};

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.file}</svg>`;
}

function formatDate(value, options = {}) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return new Intl.DateTimeFormat("en-PH", options).format(date);
}

function formatDateTime(value) {
  return formatDate(value, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function relativeDate(value) {
  if (!value) return "";
  const diff = new Date(value).getTime() - Date.now();
  const days = Math.ceil(diff / 86400000);
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due in ${days} days`;
  return formatDate(value, { month: "short", day: "numeric" });
}

function toast(message, bad = false) {
  const root = $("#toastRoot");
  root.innerHTML = `<div class="toast ${bad ? "error" : ""}">${icon(bad ? "close" : "check", 17)}<span>${esc(message)}</span></div>`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { root.innerHTML = ""; }, 3600);
}

function showError(message) {
  toast(message, true);
}

async function copyDiagnostics() {
  const summary = [
    "LearnSpace diagnostic summary",
    `Page: ${state.view}`,
    `Time: ${new Date().toISOString()}`,
    `Signed in: ${state.user ? "yes" : "no"}`,
    `Role: ${state.profile?.role || "unknown"}`,
    `Courses loaded: ${state.courses.length}`,
    `Materials loaded: ${state.materials.length}`,
    `Load errors: ${state.loadErrors.length ? state.loadErrors.map((error) => `${error.code || "error"}: ${error.message}`).join(" | ") : "none"}`
  ].join("\n");
  try {
    await navigator.clipboard.writeText(summary);
    toast("Diagnostic summary copied");
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = summary;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
    toast("Diagnostic summary copied");
  }
}

let workspaceRequest = 0;

function clearWorkspaceState() {
  workspaceRequest += 1;
  Object.assign(state, {
    user: null, profile: null, profiles: [], courses: [], enrollments: [], subjects: [],
    materials: [], bookmarks: [], announcements: [], events: [], notifications: [],
    activities: [], submissions: [], progress: [], view: "dashboard", courseTab: "learning",
    courseSearch: "", courseCategory: "all", subjectCourse: "all", subjectSearch: "",
    materialCourse: "all", materialType: "all", materialSearch: "", activityFilter: "upcoming",
    selectedCourse: null, selectedLesson: null, loading: false, loadErrors: [],
    searchQuery: "", searchType: "all", searchIndex: 0, searchResults: [], recentSearches: []
  });
  $("#modalRoot").innerHTML = "";
  document.body.style.overflow = "";
}

function switchWorkspaceUser(user) {
  clearWorkspaceState();
  state.user = user;
  readRecentSearches();
}

function recentSearchesKey() {
  return `learnspace.recentSearches.${state.user?.id || "guest"}`;
}

function readRecentSearches() {
  try {
    const value = JSON.parse(localStorage.getItem(recentSearchesKey()) || "[]");
    state.recentSearches = Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 6) : [];
  } catch { state.recentSearches = []; }
}

function rememberSearch(query) {
  const value = query.trim();
  if (!value) return;
  state.recentSearches = [value, ...state.recentSearches.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 6);
  try { localStorage.setItem(recentSearchesKey(), JSON.stringify(state.recentSearches)); } catch {}
}

function renderLoading() {
  $("#app").innerHTML = `<div class="loading"><div class="stack" style="justify-items:center;gap:14px"><div class="spinner"></div><span>Preparing your learning workspace…</span></div></div>`;
}

function renderAuth() {
  $("#app").innerHTML = `
    <div class="public-page">
      <header class="public-header">
        <a class="brand" href="#home"><span class="brand-mark">L</span><span><span class="brand-name">LearnSpace</span><span class="brand-caption">Learning workspace</span></span></a>
        <nav class="public-nav" aria-label="Public navigation"><a href="#what-is-lms">What is LMS</a><a href="#features">Features</a><a href="how-to.html">How to use</a><a href="#roles">For roles</a><a href="#about">About</a></nav>
        <button class="btn small" type="button" data-action="open-auth">Sign in ${icon("arrow", 14)}</button>
      </header>
      <main>
        <section class="public-hero" id="home">
          <div class="public-hero-copy">
            <div class="eyebrow">One place for your academic life</div>
            <h1>Learn with focus.<br>Move with purpose.</h1>
            <p>LearnSpace is a Learning Management System (LMS): a secure online platform that organizes lessons, course materials, activities, deadlines, communication, and academic progress in one place.</p>
            <div class="hero-actions"><a class="btn" href="#what-is-lms">See how it helps ${icon("arrow", 16)}</a><button class="btn secondary" type="button" data-action="open-auth">Student sign in</button></div>
            <div class="public-trust"><span>${icon("shield", 16)} Secure Supabase Auth</span><span>${icon("search", 16)} Search lessons and documents</span><span>${icon("spark", 16)} Personal and official content</span></div>
          </div>
          <aside class="public-intro-card">
            <span class="badge">Learning Management System</span>
            <h2>One workspace.<br>Less missed work.</h2>
            <p>Know what to study, where to find it, and what needs to be done next.</p>
            <ul><li>${icon("check", 16)} Official lessons and subjects in one course space</li><li>${icon("check", 16)} Personal materials kept separate from course content</li><li>${icon("check", 16)} Deadlines, announcements, and progress at a glance</li><li>${icon("check", 16)} Search across lessons and supported documents</li></ul>
            <a class="text-button" href="how-to.html">Read the complete user guide ${icon("arrow", 14)}</a>
            <button class="text-button" type="button" data-action="open-auth">Already have an account? Sign in ${icon("arrow", 14)}</button>
          </aside>
        </section>

        <section class="public-proof" aria-label="Platform benefits">
          <div><span class="list-icon">${icon("courses", 20)}</span><span><strong>Academically organized</strong><small>University, program, year, semester, subjects, and lessons.</small></span></div>
          <div><span class="list-icon blue">${icon("shield", 20)}</span><span><strong>Private by default</strong><small>Role-based access and protected file storage.</small></span></div>
          <div><span class="list-icon amber">${icon("progress", 20)}</span><span><strong>Progress you can see</strong><small>Completion, submissions, grades, and upcoming deadlines.</small></span></div>
        </section>

        <section class="public-section public-lms-definition" id="what-is-lms">
          <div class="public-section-head"><div><div class="eyebrow">What is an LMS?</div><h2>A learning system that keeps you on track.</h2></div><p>A Learning Management System is a web-based platform where students and instructors access course content, complete learning activities, communicate, and monitor academic progress.</p></div>
          <div class="student-help-grid">
            <article><span class="list-icon">${icon("book", 20)}</span><h3>Find lessons faster</h3><p>Open subjects, modules, and lessons without searching through scattered files or chat messages.</p></article>
            <article><span class="list-icon blue">${icon("calendar", 20)}</span><h3>Never miss deadlines</h3><p>See activities, exams, reminders, and announcements in one organized academic calendar.</p></article>
            <article><span class="list-icon amber">${icon("upload", 20)}</span><h3>Keep materials safe</h3><p>Access official course resources and store your own files securely in a personal material library.</p></article>
            <article><span class="list-icon">${icon("progress", 20)}</span><h3>Understand your progress</h3><p>Track completed lessons, submitted work, grades, and feedback so you know what to improve next.</p></article>
          </div>
        </section>

        <section class="public-section" id="features">
          <div class="public-section-head"><div><div class="eyebrow">Everything you need</div><h2>A complete learning workspace.</h2></div><p>Designed to reduce the clutter of scattered files, group chats, and separate portals.</p></div>
          <div class="public-feature-grid">
            <article class="public-feature"><span class="list-icon">${icon("courses", 21)}</span><h3>Courses and subjects</h3><p>Follow official course content by subject, module, lesson, year level, and semester.</p></article>
            <article class="public-feature"><span class="list-icon blue">${icon("materials", 21)}</span><h3>Learning materials</h3><p>Upload private files, keep personal resources, preview documents, and open external references.</p></article>
            <article class="public-feature"><span class="list-icon amber">${icon("activities", 21)}</span><h3>Activities and assignments</h3><p>See instructions and deadlines, submit responses, and review grades and instructor feedback.</p></article>
            <article class="public-feature"><span class="list-icon blue">${icon("search", 21)}</span><h3>Powerful global search</h3><p>Find courses, lessons, subjects, activities, and indexed text inside supported documents.</p></article>
            <article class="public-feature"><span class="list-icon">${icon("calendar", 21)}</span><h3>Calendar and notifications</h3><p>Plan personal reminders, course events, exams, and deadlines with automatic updates.</p></article>
            <article class="public-feature"><span class="list-icon amber">${icon("progress", 21)}</span><h3>Progress and bookmarks</h3><p>Track lesson completion, monitor grades, and save important content for quick access.</p></article>
          </div>
        </section>

        <section class="public-section public-roles" id="roles">
          <div class="public-section-head"><div><div class="eyebrow">Student-first workspace</div><h2>Learn first. Trusted users manage courses.</h2></div><p>LearnSpace is designed for students. Instructor and administrator tools appear only for authorized accounts and keep official course content organized.</p></div>
          <div class="public-role-grid">
            <article><span class="badge">Students</span><h3>Focus on learning</h3><p>Join private courses with your instructor's code, complete lessons, upload personal materials, submit activities, and track progress.</p></article>
            <article><span class="badge blue">Instructors</span><h3>Teach with structure</h3><p>Create courses, subjects, lessons, materials, announcements, activities, and course calendar events.</p></article>
            <article><span class="badge amber">Administrators</span><h3>Manage the platform</h3><p>Assign trusted roles, oversee users, and maintain secure access across the academic workspace.</p></article>
          </div>
        </section>

        <section class="public-section public-about" id="about">
          <div class="public-about-copy"><div class="eyebrow">About LearnSpace</div><h2>Made for the QCU learning community.</h2><p>LearnSpace is an academic learning management system designed to organize university learning in one accessible, responsive, and secure platform. It connects the existing LMS with modern course, content, communication, and progress workflows.</p><p>The project preserves existing course and enrollment data while expanding the system through safe, version-controlled Supabase migrations.</p></div>
          <aside class="public-developer"><span class="brand-mark">${icon("users", 22)}</span><div><div class="eyebrow">Project team</div><h3>Developed by the QCU LMS project team</h3><p>Frontend experience, Supabase integration, database security, storage, and academic workflows.</p><a class="text-button" href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b" target="_blank" rel="noopener">View project repository ${icon("arrow", 14)}</a></div></aside>
        </section>

        <section class="public-cta"><div><div class="eyebrow">Your workspace is ready</div><h2>Bring your courses and learning materials together.</h2></div><button class="btn" type="button" data-action="open-auth" style="background:var(--lime);color:var(--forest)">Sign in to LearnSpace ${icon("arrow", 16)}</button></section>
      </main>
      <footer class="public-footer"><div><a class="brand" href="#home"><span class="brand-mark">L</span><span><span class="brand-name">LearnSpace</span><span class="brand-caption">Learning workspace</span></span></a><p>One secure place for courses, content, communication, and academic progress.</p></div><nav aria-label="Footer navigation"><a href="#what-is-lms">What is LMS</a><a href="#features">Features</a><a href="how-to.html">How to use</a><a href="#roles">For roles</a><a href="#about">About</a><button class="footer-signin" type="button" data-action="open-auth">Sign in</button><a href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b/issues" target="_blank" rel="noopener">Report an issue</a></nav><small>© ${new Date().getFullYear()} LearnSpace · Quezon City University learning community</small></footer>
    </div>`;
}

function openAuthModal(notice = "") {
  const signup = state.authMode === "signup";
  openModal(signup ? "Create your LearnSpace account" : "Sign in to LearnSpace", `
    <div id="authMessage">${notice ? `<div class="notice">${icon("check", 17)}<span>${esc(notice)}</span></div>` : ""}</div>
    <p class="muted" style="margin-bottom:20px">${signup ? "Create a student account to access your courses, materials, activities, and progress." : "Use your account to continue to your personal learning workspace."}</p>
    <form data-form="auth">
      <div class="field"><label for="authEmail">Email address</label><input id="authEmail" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div>
      <div class="field"><label for="authPassword">Password</label><input id="authPassword" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" required minlength="6" placeholder="At least 6 characters"></div>
      <button class="btn block" type="submit">${signup ? "Create account" : "Sign in"} ${icon("arrow", 16)}</button>
    </form>
    <div class="auth-switch">${signup ? "Already have an account?" : "New to LearnSpace?"} <button class="link-button" type="button" data-action="toggle-auth">${signup ? "Sign in" : "Create account"}</button></div>
    <div class="auth-footer">Your account is securely managed by Supabase Auth.</div>
  `);
}

function navItem(view, label, iconName, count = 0) {
  return `<button class="nav-item ${state.view === view ? "active" : ""}" data-action="nav" data-view="${view}">${icon(iconName, 18)}<span>${label}</span>${count ? `<span class="nav-count">${count > 99 ? "99+" : count}</span>` : ""}</button>`;
}

function renderShell() {
  const unread = state.notifications.filter((item) => !item.read_at).length;
  const upcoming = state.activities.filter((item) => new Date(item.due_at) >= new Date() && (isSubmissionReviewer() || !state.submissions.some((sub) => sub.activity_id === item.id && sub.student_id === state.user?.id))).length;
  $("#app").innerHTML = `
    <div class="app-shell">
      <div class="mobile-overlay" data-action="close-sidebar" ${state.sidebarOpen ? "" : "hidden"}></div>
      <aside class="sidebar ${state.sidebarOpen ? "open" : ""}" aria-label="Main navigation">
        <a class="brand" href="#" data-action="nav" data-view="home"><span class="brand-mark">L</span><span><span class="brand-name">LearnSpace</span><span class="brand-caption">Learning workspace</span></span></a>
        <button class="sidebar-search" data-action="open-search">${icon("search", 17)}<span>Search anything</span><kbd>Ctrl K</kbd></button>
        <div class="nav-label">Workspace</div>
        <nav class="nav-list">
          ${navItem("home", "Home", "home")}
          ${navItem("dashboard", "Dashboard", "dashboard")}
          ${navItem("courses", "My courses", "courses", state.enrollments.length)}
          ${navItem("subjects", "My subjects", "subjects")}
          ${navItem("materials", "Materials", "materials")}
          ${navItem("activities", "Activities", "activities", upcoming)}
        </nav>
        <div class="nav-label">Academic</div>
        <nav class="nav-list">
          ${navItem("calendar", "Calendar", "calendar")}
          ${navItem("announcements", "Announcements", "announcements")}
          ${navItem("progress", "Progress & grades", "progress")}
        </nav>
        <div class="nav-label">Personal</div>
        <nav class="nav-list">
          ${navItem("bookmarks", "Bookmarks", "bookmarks", state.bookmarks.length)}
          ${navItem("notifications", "Notifications", "notifications", unread)}
        </nav>
        <div class="nav-label">Account</div>
        <nav class="nav-list">
          ${navItem("profile", "Profile", "profile")}
          ${isAdmin() ? navItem("admin", "Administration", "shield") : ""}
          <button class="nav-item" data-action="open-guide">${icon("help", 18)}<span>How to use</span></button>
          ${navItem("help", "Help & support", "help")}
        </nav>
        <div class="sidebar-footer">
          <div class="sidebar-user"><div class="avatar">${esc(initials(displayName()))}</div><div><strong>${esc(displayName())}</strong><span>${esc(state.profile?.role || "student")}</span></div></div>
          <button class="text-button" data-action="signout">${icon("logout", 15)} Sign out</button>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="topbar-left"><button class="icon-button menu-button" data-action="toggle-sidebar" aria-label="Open navigation">${icon("menu", 19)}</button><div class="breadcrumb">LearnSpace <span style="margin:0 6px;color:#aab5ae">/</span> <strong>${esc(pageTitle())}</strong></div></div>
          <div class="topbar-right">
            <button class="topbar-search" data-action="open-search">${icon("search", 17)}<span>Search courses, lessons, materials…</span></button>
            <button class="icon-button" data-action="nav" data-view="notifications" aria-label="Notifications">${icon("bell", 18)}${unread ? '<span class="notification-dot"></span>' : ""}</button>
            <button class="avatar" data-action="nav" data-view="profile" aria-label="Open profile">${esc(initials(displayName()))}</button>
          </div>
        </header>
        <div class="content" id="content"></div>
        <footer class="app-footer"><span><strong>LearnSpace</strong> · Developed by the QCU LMS project team</span><a href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b/issues" target="_blank" rel="noopener">Help & issue reporting ${icon("arrow", 12)}</a></footer>
      </main>
    </div>`;
  renderView();
}

function pageTitle() {
  return ({ home: "Home", dashboard: "Dashboard", courses: "My courses", course: "Course", subjects: "My subjects", materials: "Learning materials", activities: "Activities & assignments", calendar: "Calendar", announcements: "Announcements", progress: "Progress & grades", bookmarks: "Bookmarks", notifications: "Notifications", profile: "Profile & settings", admin: "Administration", help: "Help & support" })[state.view] || "LearnSpace";
}

function pageHead(title, subtitle, actions = "", eyebrow = "Learning workspace") {
  return `<div class="page-head"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p class="page-subtitle">${esc(subtitle)}</p></div>${actions ? `<div class="head-actions">${actions}</div>` : ""}</div>`;
}

function schemaNotice() {
  if (!state.loadErrors.length) return "";
  const missing = state.loadErrors.some((error) => error.code === "42P01" || error.code === "PGRST205");
  if (!missing) return `<div class="notice error">${icon("close", 17)}<span>Some workspace data could not be loaded: ${esc(state.loadErrors[0].message)}</span></div>`;
  return `<div class="notice warning">${icon("shield", 17)}<span>Core LMS data is available. New academic tables are not active yet; run the included additive migration in Supabase to enable subjects, materials, activities, calendar, and notifications.</span></div>`;
}

function renderView() {
  const content = $("#content");
  if (!content) return;
  const renderers = {
    home: renderHome,
    dashboard: renderDashboard,
    courses: renderCourses,
    course: renderCourse,
    subjects: renderSubjects,
    materials: renderMaterials,
    activities: renderActivities,
    calendar: renderCalendar,
    announcements: renderAnnouncements,
    progress: renderProgress,
    bookmarks: renderBookmarks,
    notifications: renderNotifications,
    profile: renderProfile,
    admin: renderAdmin,
    help: renderHelp
  };
  content.innerHTML = schemaNotice() + (renderers[state.view] || renderDashboard)();
  if (state.view === "calendar") requestAnimationFrame(() => {});
}

function renderHome() {
  const enrolled = enrolledCourses();
  const next = upcomingActivities()[0];
  return `
    ${pageHead(`Welcome back, ${displayName().split(" ")[0]}.`, "Your courses, resources, and academic deadlines are organized in one calm workspace.", `<button class="btn" data-action="nav" data-view="courses">Continue learning ${icon("arrow", 16)}</button>`, "Your learning home")}
    <section class="dashboard-hero">
      <div>
        <div class="eyebrow">Pick up where you left off</div>
        <h1>${enrolled.length ? esc(enrolled[0].title) : "Make this semester feel manageable."}</h1>
        <p>${enrolled.length ? `${completedLessonCount(enrolled[0].id)} of ${lessonCount(enrolled[0].id)} lessons completed. Your next step is ready when you are.` : "Join with a course code from your instructor, then start building a learning routine that works for you."}</p>
        <div class="hero-actions"><button class="btn" style="background:var(--lime);color:var(--forest)" data-action="${enrolled.length ? "open-course" : "nav"}" ${enrolled.length ? `data-id="${enrolled[0].id}"` : 'data-view="courses"'}>${enrolled.length ? "Open course" : "Join a course"} ${icon("arrow", 16)}</button><button class="btn secondary" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.2)" data-action="open-search">${icon("search", 16)} Find a resource</button></div>
      </div>
      <div class="hero-panel"><div class="hero-panel-label">${next ? "Next deadline" : "Weekly focus"}</div><strong>${next ? esc(next.title) : "Build your rhythm"}</strong><p style="color:#b8cbc1;font-size:12px;margin-bottom:16px">${next ? relativeDate(next.due_at) : "Open your dashboard to see upcoming work."}</p>${enrolled.length ? progressBar(enrolled[0].id, true) : ""}</div>
    </section>
    <section class="stats">
      ${statCard("Enrolled courses", enrolled.length, "courses", "Your active learning spaces")}
      ${statCard("Subjects", state.subjects.length, "subjects", "Across your courses")}
      ${statCard("Pending activities", upcomingActivities().length, "activities", "Deadlines to plan for")}
      ${statCard("Saved resources", state.bookmarks.length, "bookmarks", "Ready when you need them")}
    </section>
    <section class="section">
      <div class="section-head"><div><h2>Your courses</h2><p>Continue learning in your current courses.</p></div><button class="text-button" data-action="nav" data-view="courses">View all ${icon("arrow", 15)}</button></div>
      ${enrolled.length ? `<div class="course-grid">${enrolled.slice(0, 3).map((course) => courseCard(course)).join("")}</div>` : emptyState("courses", "No courses yet", "Ask your instructor for a course code, then join your first course.", `<button class="btn" data-action="nav" data-view="courses">Join a course</button>`)}
    </section>`;
}

function renderDashboard() {
  const enrolled = enrolledCourses();
  const taught = state.courses.filter((course) => course.instructor_id === state.user.id);
  const upcoming = upcomingActivities().slice(0, 5);
  const announcements = state.announcements.slice(0, 4);
  const continueCourse = enrolled[0];
  return `
    ${pageHead(`Good to see you, ${displayName().split(" ")[0]}.`, "Here is what needs your attention today, without the clutter.", `<button class="btn secondary" data-action="nav" data-view="calendar">${icon("calendar", 16)} View calendar</button><button class="btn" data-action="open-search">${icon("search", 16)} Find anything</button>`)}
    <section class="dashboard-hero">
      <div>
        <div class="eyebrow">${continueCourse ? "Continue learning" : "Your learning workspace"}</div>
        <h1>${continueCourse ? esc(continueCourse.title) : "A clear view of your academic life."}</h1>
        <p>${continueCourse ? `You have completed ${completedLessonCount(continueCourse.id)} of ${lessonCount(continueCourse.id)} lessons. Keep your momentum with one focused session.` : "Join a private course to see your progress, upcoming work, and saved learning materials here."}</p>
        <div class="hero-actions">${continueCourse ? `<button class="btn" style="background:var(--lime);color:var(--forest)" data-action="open-course" data-id="${continueCourse.id}">Resume course ${icon("arrow", 16)}</button>` : `<button class="btn" style="background:var(--lime);color:var(--forest)" data-action="nav" data-view="courses">Join a course ${icon("arrow", 16)}</button>`}<button class="btn secondary" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.2)" data-action="nav" data-view="materials">${icon("materials", 16)} My materials</button></div>
      </div>
      <div class="hero-panel"><div class="hero-panel-label">Course progress</div><strong>${continueCourse ? `${courseProgress(continueCourse.id)}%` : "Ready to begin"}</strong><p style="color:#b8cbc1;font-size:12px;margin-bottom:16px">${continueCourse ? `${completedLessonCount(continueCourse.id)} lessons completed` : "Your progress will appear here"}</p>${continueCourse ? progressBar(continueCourse.id, true) : ""}</div>
    </section>
    <section class="stats">
      ${statCard("My courses", enrolled.length, "courses", `${taught.length} course${taught.length === 1 ? "" : "s"} you teach`)}
      ${statCard("Upcoming deadlines", upcomingActivities().length, "clock", `${upcoming.length ? relativeDate(upcoming[0].due_at) : "You are all caught up"}`)}
      ${statCard("Learning materials", state.materials.length, "materials", `${state.materials.filter((item) => item.is_personal).length} personal uploads`)}
      ${statCard("Unread updates", state.notifications.filter((item) => !item.read_at).length, "notifications", "Announcements and reminders")}
    </section>
    <div class="grid two">
      <section class="card list-card">
        <div class="section-head" style="padding:20px 20px 0;margin-bottom:0"><div><h2>Upcoming activities</h2><p>Plan ahead and stay on track.</p></div><button class="text-button" data-action="nav" data-view="activities">View all</button></div>
        ${upcoming.length ? upcoming.map(activityRow).join("") : emptyState("activities", "No upcoming deadlines", "New activities and assignments will appear here.", "", true)}
      </section>
      <section class="card list-card">
        <div class="section-head" style="padding:20px 20px 0;margin-bottom:0"><div><h2>Recent announcements</h2><p>Updates from your courses.</p></div><button class="text-button" data-action="nav" data-view="announcements">View all</button></div>
        ${announcements.length ? announcements.map((item) => `<div class="list-row"><div class="list-icon blue">${icon("announcements", 18)}</div><div class="list-main"><strong>${esc(item.title)}</strong><p>${esc(item.courses?.title || "Course update")} · ${formatDate(item.created_at, { month: "short", day: "numeric" })}</p></div>${icon("chevron", 16)}</div>`).join("") : emptyState("announcements", "No announcements", "Course updates will show up here.", "", true)}
      </section>
    </div>
    <section class="section">
      <div class="section-head"><div><h2>Recently added materials</h2><p>Resources uploaded across your courses.</p></div><button class="text-button" data-action="nav" data-view="materials">Browse materials ${icon("arrow", 15)}</button></div>
      ${state.materials.length ? `<div class="card list-card">${state.materials.slice(0, 5).map(materialRow).join("")}</div>` : emptyState("materials", "No materials yet", "Upload a PDF, document, image, or useful link to start your resource library.", `<button class="btn" data-action="create-material">Upload material</button>`)}
    </section>`;
}

function statCard(label, value, iconName, note) {
  return `<div class="card stat"><div class="stat-top"><span>${esc(label)}</span><span class="stat-icon">${icon(iconName, 17)}</span></div><strong>${value}</strong><small>${esc(note)}</small></div>`;
}

function emptyState(iconName, title, text, action = "", compact = false) {
  return `<div class="empty" style="${compact ? "border:0;background:transparent;padding:30px 18px" : ""}"><div class="empty-icon">${icon(iconName, 23)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

function enrolledCourses() {
  return state.courses.filter((course) => isEnrolled(course.id) || course.instructor_id === state.user.id);
}

function lessonCount(courseId) {
  return courseById(courseId)?.lms_lessons?.length || 0;
}

function completedLessonCount(courseId) {
  const lessons = courseById(courseId)?.lms_lessons || [];
  const done = new Set(state.progress.filter((item) => item.completed).map((item) => item.lesson_id));
  return lessons.filter((lesson) => done.has(lesson.id)).length;
}

function courseProgress(courseId) {
  const total = lessonCount(courseId);
  return total ? Math.round((completedLessonCount(courseId) / total) * 100) : 0;
}

function progressBar(courseId, hero = false) {
  const value = courseProgress(courseId);
  return `<div class="progress-track"><span style="width:${value}%"></span></div>${hero ? "" : `<div class="row between" style="margin-top:7px;color:var(--muted);font-size:11px"><span>${completedLessonCount(courseId)} of ${lessonCount(courseId)} lessons</span><strong style="color:var(--ink)">${value}%</strong></div>`}`;
}

function courseCoverClass(id) {
  const classes = ["", "blue", "amber", "rose", "lilac"];
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return classes[Math.abs(hash) % classes.length];
}

function isBookmarked(type, id) {
  return state.bookmarks.some((item) => item[`${type}_id`] === id);
}

function courseCard(course) {
  const enrolled = isEnrolled(course.id);
  const manage = canManage(course.id);
  const lessons = lessonCount(course.id);
  return `<article class="card course-card">
    <div class="course-cover ${courseCoverClass(course.id)}"><button class="bookmark-button ${isBookmarked("course", course.id) ? "active" : ""}" data-action="toggle-bookmark" data-type="course" data-id="${course.id}" aria-label="Bookmark course">${icon("bookmarks", 16)}</button><span class="course-code">${esc(course.level || "Course")}</span><strong>${esc(course.title)}</strong></div>
    <div class="course-body"><div class="course-meta">${icon("users", 13)}<span>${esc(course.category || "General")}</span><span>·</span><span>${lessons} lesson${lessons === 1 ? "" : "s"}</span></div><h3>${esc(course.title)}</h3><p>${esc(course.description || "A focused course to help you build new skills.")}</p><div class="course-progress">${progressBar(course.id)}</div><div class="course-actions"><button class="btn small" data-action="open-course" data-id="${course.id}">${manage ? "Manage course" : enrolled ? "Continue" : "View course"} ${icon("arrow", 14)}</button>${manage ? `<button class="btn secondary small" data-action="edit-course" data-id="${course.id}">Edit</button>` : ""}</div></div>
  </article>`;
}

function renderCourses() {
  const query = state.courseSearch.toLowerCase();
  const teaching = state.courses.filter((course) => course.instructor_id === state.user.id || isAdmin());
  const learning = enrolledCourses();
  const source = state.courseTab === "teaching" ? teaching : learning;
  const categories = [...new Set(source.map((course) => course.category || "General"))].sort();
  const filtered = source.filter((course) => {
    const matchesQuery = `${course.title} ${course.description} ${course.category} ${course.university} ${course.program}`.toLowerCase().includes(query);
    const matchesCategory = state.courseCategory === "all" || (course.category || "General") === state.courseCategory;
    return matchesQuery && matchesCategory;
  });
  const canTeach = canCreateCourse() || isAdmin();
  return `
    ${pageHead("Your courses, organized.", canTeach ? "Join a private course with your instructor's code, or manage the courses you teach." : "Join with the private code shared by your instructor. Only courses you join will appear here.", canCreateCourse() ? `<button class="btn" data-action="create-course">${icon("plus", 16)} Create course</button>` : "")}
    <section class="card card-pad" style="margin-bottom:18px">
      <div class="section-head" style="padding:0;margin-bottom:12px"><div><h2>Join a private course</h2><p>Enter the course code shared by your instructor. Other users' courses stay hidden.</p></div><span class="badge">Code required</span></div>
      <form data-form="join-course" class="toolbar" style="margin:0"><div class="search-field">${icon("courses", 17)}<input name="join_code" required minlength="8" maxlength="16" autocomplete="off" placeholder="e.g. A1B2C3D4" aria-label="Course code" style="text-transform:uppercase"></div><button class="btn" type="submit">Join course ${icon("arrow", 15)}</button></form>
    </section>
    <div class="tabs" style="width:max-content;margin-bottom:18px"><button class="tab ${state.courseTab === "learning" ? "active" : ""}" data-action="course-tab" data-tab="learning">My learning <span class="muted">${learning.length}</span></button>${canTeach ? `<button class="tab ${state.courseTab === "teaching" ? "active" : ""}" data-action="course-tab" data-tab="teaching">Teaching <span class="muted">${teaching.length}</span></button>` : ""}</div>
    <div class="toolbar"><div class="search-field">${icon("search", 17)}<input data-input="course-search" value="${esc(state.courseSearch)}" placeholder="Search your courses" aria-label="Search courses"></div><select data-input="course-category" aria-label="Filter by category"><option value="all">All categories</option>${categories.map((category) => `<option value="${esc(category)}" ${state.courseCategory === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></div>
    ${filtered.length ? `<div class="course-grid">${filtered.map(courseCard).join("")}</div>` : emptyState("courses", "No courses found", learning.length ? "Try a different search or category filter." : "Join with a course code from your instructor to get started.")}`;
}

function renderCourse() {
  const course = courseById(state.selectedCourse);
  if (!course) return emptyState("courses", "Course not found", "Return to your courses to choose another learning space.", `<button class="btn" data-action="nav" data-view="courses">Back to courses</button>`);
  const lessons = [...(course.lms_lessons || [])].sort((a, b) => a.position - b.position);
  const subjects = state.subjects.filter((item) => item.course_id === course.id);
  const materials = state.materials.filter((item) => item.course_id === course.id);
  const done = new Set(state.progress.filter((item) => item.completed).map((item) => item.lesson_id));
  return `
    <button class="text-button" data-action="nav" data-view="courses" style="margin-bottom:18px">${icon("back", 15)} Back to courses</button>
    ${pageHead(course.title, course.description || "Your course learning space.", `${buttonBookmark("course", course.id)}${canManage(course.id) ? `<button class="btn secondary" data-action="edit-course" data-id="${course.id}">${icon("edit", 15)} Edit course</button><button class="btn" data-action="create-subject" data-course="${course.id}">${icon("plus", 15)} Add subject</button>` : ""}`, course.university || "Course workspace")}
    <div class="grid three" style="margin-bottom:18px">${statCard("Course progress", `${courseProgress(course.id)}%`, "progress", `${completedLessonCount(course.id)} of ${lessons.length} lessons`)}${statCard("Subjects", subjects.length, "subjects", "Organized course content")}${statCard("Materials", materials.length, "materials", "Resources and references")}</div>
    <div class="lesson-layout">
      <section class="card lesson-list"><div class="section-head" style="padding:20px 20px 0;margin-bottom:0"><div><h2>Lessons</h2><p>Work through the course in order.</p></div>${canManage(course.id) ? `<button class="btn small" data-action="create-lesson" data-course="${course.id}">${icon("plus", 14)} Add lesson</button>` : ""}</div>${lessons.length ? lessons.map((lesson) => `<button class="lesson-row ${done.has(lesson.id) ? "completed" : ""}" data-action="open-lesson" data-course="${course.id}" data-id="${lesson.id}"><span class="lesson-number">${done.has(lesson.id) ? icon("check", 15) : lesson.position}</span><span class="lesson-content"><strong>${esc(lesson.title)}</strong><span>${esc((lesson.content || "Open lesson").slice(0, 100))}</span></span><span class="muted" style="font-size:11px">${lesson.duration_minutes || 0} min</span>${icon("chevron", 16)}</button>`).join("") : emptyState("book", "No lessons yet", canManage(course.id) ? "Add the first lesson to start this course." : "Lessons will appear here when your instructor adds them.", canManage(course.id) ? `<button class="btn" data-action="create-lesson" data-course="${course.id}">Add first lesson</button>` : "", true)}</section>
      <aside class="card card-pad detail-panel"><h3>Course details</h3><dl class="detail-list"><div><dt>University</dt><dd>${esc(course.university || "Not specified")}</dd></div><div><dt>Department</dt><dd>${esc(course.department || "Not specified")}</dd></div><div><dt>Program</dt><dd>${esc(course.program || "Not specified")}</dd></div><div><dt>Year level</dt><dd>${esc(course.year_level || "Not specified")}</dd></div><div><dt>Semester</dt><dd>${esc(course.semester || "Not specified")}</dd></div><div><dt>Level</dt><dd>${esc(course.level || "Beginner")}</dd></div></dl><div class="section-head" style="margin:22px 0 10px"><h3>Subjects</h3><button class="text-button" data-action="nav" data-view="subjects">View all</button></div>${subjects.length ? subjects.map((subject) => `<button class="lesson-row" style="border:0;padding:10px 0" data-action="view-subject-materials" data-id="${subject.id}"><span class="lesson-number">${icon("subjects", 15)}</span><span class="lesson-content"><strong>${esc(subject.title)}</strong><span>${esc(subject.code || "Subject")}</span></span>${icon("chevron", 15)}</button>`).join("") : `<p class="muted" style="font-size:12px">No subjects added yet.</p>`}</aside>
    </div>`;
}

function buttonBookmark(type, id) {
  return `<button class="btn secondary ${isBookmarked(type, id) ? "active" : ""}" data-action="toggle-bookmark" data-type="${type}" data-id="${id}">${icon("bookmarks", 15)} ${isBookmarked(type, id) ? "Saved" : "Save"}</button>`;
}

function renderSubjects() {
  const filtered = state.subjects.filter((subject) => {
    const course = courseById(subject.course_id);
    const matchesCourse = state.subjectCourse === "all" || subject.course_id === state.subjectCourse;
    return matchesCourse && `${subject.title} ${subject.code} ${subject.description} ${course?.title}`.toLowerCase().includes(state.subjectSearch.toLowerCase());
  });
  return `
    ${pageHead("Subjects & modules", "Official course subjects and your own personal subjects, kept in one place.", `<button class="btn" data-action="create-subject">${icon("plus", 16)} Add subject</button>`)}
    <div class="toolbar"><div class="search-field">${icon("search", 17)}<input id="subjectSearch" data-input="subject-search" value="${esc(state.subjectSearch)}" placeholder="Search subjects" aria-label="Search subjects"></div><select data-input="subject-course" aria-label="Filter subjects by course"><option value="all">All courses</option>${state.courses.map((course) => `<option value="${course.id}" ${state.subjectCourse === course.id ? "selected" : ""}>${esc(course.title)}</option>`).join("")}</select></div>
    ${filtered.length ? `<div class="grid three">${filtered.map((subject) => { const course = courseById(subject.course_id); const count = state.materials.filter((item) => item.subject_id === subject.id).length; return `<article class="card card-pad"><div class="row between"><span class="list-icon">${icon("subjects", 19)}</span>${buttonBookmark("subject", subject.id)}</div><div class="eyebrow" style="margin-top:17px">${esc(subject.code || "Subject")}</div><h3 style="margin-top:4px">${esc(subject.title)}</h3><p class="muted" style="margin-top:7px;min-height:42px">${esc(subject.description || "No description added.")}</p><div class="row between" style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)"><span class="muted" style="font-size:12px">${esc(course?.title || "Personal subject")}<br>${count} material${count === 1 ? "" : "s"}</span><button class="btn small secondary" data-action="view-subject-materials" data-id="${subject.id}">Open ${icon("arrow", 13)}</button></div></article>`; }).join("")}</div>` : emptyState("subjects", "No subjects found", "Add an official subject or create a personal subject for material that is not yet in the LMS.", `<button class="btn" data-action="create-subject">Add subject</button>`)}`;
}

function materialIcon(material) {
  if (material.external_url) return "link";
  if (material.material_type === "image") return "image";
  return "file";
}

function materialRow(material) {
  const course = courseById(material.course_id);
  const subject = subjectById(material.subject_id);
  return `<div class="list-row"><div class="list-icon ${material.is_personal ? "amber" : ""}">${icon(materialIcon(material), 18)}</div><div class="list-main"><strong>${esc(material.title)}</strong><p>${esc([course?.title, subject?.title, material.material_type].filter(Boolean).join(" · ") || "Learning material")}</p></div><div class="list-side"><span class="badge ${material.is_personal ? "amber" : "neutral"}">${material.is_personal ? "Personal" : "Course"}</span><div class="muted" style="font-size:10px;margin-top:4px">${formatDate(material.created_at, { month: "short", day: "numeric" })}</div></div><div class="row" style="gap:4px"><button class="icon-button" style="width:34px;height:34px" data-action="toggle-bookmark" data-type="material" data-id="${material.id}" aria-label="Bookmark material">${icon("bookmarks", 15)}</button><button class="icon-button" style="width:34px;height:34px" data-action="preview-material" data-id="${material.id}" aria-label="Preview material">${icon("eye", 15)}</button><button class="icon-button" style="width:34px;height:34px" data-action="download-material" data-id="${material.id}" aria-label="Download material">${icon("download", 15)}</button>${material.uploaded_by === state.user.id ? `<button class="icon-button" style="width:34px;height:34px" data-action="delete-material" data-id="${material.id}" aria-label="Delete material">${icon("trash", 15)}</button>` : ""}</div></div>`;
}

function renderMaterials() {
  const filtered = state.materials.filter((material) => {
    const course = courseById(material.course_id);
    const subject = subjectById(material.subject_id);
    const matchesCourse = state.materialCourse === "all" || material.course_id === state.materialCourse;
    const matchesType = state.materialType === "all" || material.material_type === state.materialType;
    const matchesSearch = `${material.title} ${material.description} ${material.content_text || ""} ${course?.title} ${subject?.title}`.toLowerCase().includes(state.materialSearch.toLowerCase());
    return matchesCourse && matchesType && matchesSearch;
  });
  return `
    ${pageHead("Learning materials", "Upload personal resources, organize course files, and preview or download them whenever you need.", `<button class="btn" data-action="create-material">${icon("upload", 16)} Upload material</button>`)}
    <div class="toolbar"><div class="search-field">${icon("search", 17)}<input data-input="material-search" value="${esc(state.materialSearch)}" placeholder="Search titles, descriptions, subjects" aria-label="Search materials"></div><select data-input="material-course" aria-label="Filter materials by course"><option value="all">All courses</option>${state.courses.map((course) => `<option value="${course.id}" ${state.materialCourse === course.id ? "selected" : ""}>${esc(course.title)}</option>`).join("")}</select><select data-input="material-type" aria-label="Filter by material type"><option value="all">All types</option>${["pdf", "document", "presentation", "image", "text", "module", "activity", "reference", "link", "other"].map((type) => `<option value="${type}" ${state.materialType === type ? "selected" : ""}>${type[0].toUpperCase() + type.slice(1)}</option>`).join("")}</select></div>
    ${filtered.length ? `<div class="card list-card">${filtered.map(materialRow).join("")}</div>` : emptyState("materials", "No materials found", "Upload your own PDF, document, image, presentation, or a useful external link.", `<button class="btn" data-action="create-material">Upload material</button>`)}`;
}

function upcomingActivities() {
  return state.activities.filter((activity) => new Date(activity.due_at) >= new Date()).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
}

function submissionFor(activityId) {
  return state.submissions.find((item) => item.activity_id === activityId && item.student_id === state.user?.id);
}

function activityRow(activity) {
  if (canManage(activity.course_id)) {
    const submissions = activitySubmissions(activity.id);
    const graded = submissions.filter((item) => item.grade != null).length;
    return `<div class="list-row"><div class="list-icon">${icon("activities", 18)}</div><div class="list-main"><strong>${esc(activity.title)}</strong><p>${esc(courseById(activity.course_id)?.title || "Course activity")} · ${relativeDate(activity.due_at)}</p></div><div class="list-side"><span class="badge ${submissions.length ? "" : "amber"}">${submissions.length} submission${submissions.length === 1 ? "" : "s"}</span><div class="muted" style="font-size:11px;margin-top:4px">${graded} graded</div></div><button class="btn small secondary" data-action="review-activity" data-id="${activity.id}">Review ${icon("arrow", 13)}</button></div>`;
  }
  const submission = submissionFor(activity.id);
  const overdue = new Date(activity.due_at) < new Date() && !submission;
  const status = submission ? (submission.grade != null ? "Graded" : "Submitted") : overdue ? "Overdue" : "Pending";
  return `<div class="list-row"><div class="list-icon ${overdue ? "red" : submission ? "" : "amber"}">${icon("activities", 18)}</div><div class="list-main"><strong>${esc(activity.title)}</strong><p>${esc(courseById(activity.course_id)?.title || "Course activity")} · ${relativeDate(activity.due_at)}</p></div><div class="list-side"><span class="badge ${submission ? "" : overdue ? "red" : "amber"}">${status}</span>${submission?.grade != null ? `<div class="muted" style="font-size:11px;margin-top:4px">Grade: ${esc(submission.grade)}/${esc(activity.max_points || 100)}</div>` : ""}</div><button class="btn small ${submission ? "secondary" : ""}" data-action="${submission ? "view-submission" : "submit-activity"}" data-id="${activity.id}">${submission ? "View" : "Submit"} ${icon("arrow", 13)}</button></div>`;
}

function renderActivities() {
  const filtered = state.activities.filter((activity) => {
    const submission = submissionFor(activity.id);
    if (state.activityFilter === "submitted") return canManage(activity.course_id) ? activitySubmissions(activity.id).length > 0 : Boolean(submission);
    if (state.activityFilter === "upcoming") return new Date(activity.due_at) >= new Date() && (canManage(activity.course_id) || !submission);
    return true;
  }).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const canCreate = state.courses.some((course) => canManage(course.id));
  return `
    ${pageHead("Activities & assignments", "Track instructions, deadlines, submissions, and grades in one place.", canCreate ? `<button class="btn" data-action="create-activity">${icon("plus", 16)} Create activity</button>` : "")}
    <div class="tabs" style="width:max-content;margin-bottom:18px">${[["upcoming", "Upcoming"], ["submitted", "Submitted"], ["all", "All activities"]].map(([value, label]) => `<button class="tab ${state.activityFilter === value ? "active" : ""}" data-action="activity-filter" data-filter="${value}">${label}</button>`).join("")}</div>
    ${filtered.length ? `<div class="card list-card">${filtered.map(activityRow).join("")}</div>` : emptyState("activities", "Nothing here right now", state.activityFilter === "upcoming" ? "You have no pending upcoming activities. Enjoy the breathing room." : state.activityFilter === "submitted" ? (isSubmissionReviewer() ? "No student submissions have been received yet." : "You have not submitted any activities yet.") : "Activities will appear here when they are assigned.", "", true)}`;
}

function calendarEvents() {
  const events = state.events.map((event) => ({ ...event, kind: "event", title: event.title, date: event.starts_at }));
  const deadlines = state.activities.map((activity) => ({ ...activity, kind: "deadline", title: activity.title, date: activity.due_at }));
  return [...events, ...deadlines];
}

function renderCalendar() {
  const date = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth(), 1);
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = (date.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();
  const today = new Date();
  const events = calendarEvents();
  let cells = "";
  for (let i = 0; i < 42; i++) {
    const dayNumber = i - firstDay + 1;
    const outside = dayNumber < 1 || dayNumber > daysInMonth;
    const currentDay = outside ? (dayNumber < 1 ? daysInPrev + dayNumber : dayNumber - daysInMonth) : dayNumber;
    const cellDate = new Date(year, month + (outside ? (dayNumber < 1 ? -1 : 1) : 0), currentDay);
    const key = `${cellDate.getFullYear()}-${cellDate.getMonth()}-${cellDate.getDate()}`;
    const dayEvents = events.filter((event) => { const d = new Date(event.date); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` === key; });
    cells += `<div class="calendar-day ${outside ? "outside" : ""} ${cellDate.toDateString() === today.toDateString() ? "today" : ""}"><span class="day-number">${currentDay}</span>${dayEvents.slice(0, 3).map((event) => `<button class="calendar-event ${event.kind}" data-action="open-event" data-kind="${event.kind}" data-id="${event.id}">${esc(event.title)}</button>`).join("")}${dayEvents.length > 3 ? `<span class="muted" style="font-size:9px">+${dayEvents.length - 3} more</span>` : ""}</div>`;
  }
  return `
    ${pageHead("Calendar & schedule", "Assignment deadlines, exams, academic events, and your personal reminders.", `<button class="btn" data-action="create-event">${icon("plus", 16)} Add event</button>`)}
    <section class="card calendar"><div class="row between" style="padding:18px 20px"><div><h2>${formatDate(date, { month: "long", year: "numeric" })}</h2><p class="muted" style="font-size:12px;margin-top:3px">${events.length} scheduled item${events.length === 1 ? "" : "s"}</p></div><div class="row"><button class="icon-button" data-action="calendar-prev" aria-label="Previous month">${icon("back", 16)}</button><button class="btn secondary small" data-action="calendar-today">Today</button><button class="icon-button" data-action="calendar-next" aria-label="Next month">${icon("arrow", 16)}</button></div></div><div class="calendar-head">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => `<span>${day}</span>`).join("")}</div><div class="calendar-grid">${cells}</div></section>`;
}

function renderAnnouncements() {
  const canCreate = state.courses.some((course) => canManage(course.id));
  return `
    ${pageHead("Announcements", "Important course updates and academic notices, kept together.", canCreate ? `<button class="btn" data-action="create-announcement">${icon("plus", 16)} Post announcement</button>` : "")}
    ${state.announcements.length ? `<div class="stack">${state.announcements.map((item) => `<article class="card card-pad"><div class="row between"><div class="row"><span class="list-icon blue">${icon("announcements", 18)}</span><div><div class="eyebrow">${esc(courseById(item.course_id)?.title || "Course announcement")}</div><h3 style="margin-top:3px">${esc(item.title)}</h3></div></div><span class="muted" style="font-size:11px">${formatDateTime(item.created_at)}</span></div><p style="margin-top:16px;color:#45544c;line-height:1.7;white-space:pre-wrap">${esc(item.content)}</p></article>`).join("")}</div>` : emptyState("announcements", "No announcements", "Course announcements and academic updates will appear here.")}`;
}

function renderProgress() {
  const courses = enrolledCourses();
  return `
    ${pageHead("Progress & grades", "A clear view of completed lessons, submitted work, and the grades you have received.")}
    ${courses.length ? `<div class="grid two">${courses.map((course) => { const lessons = course.lms_lessons || []; const activities = state.activities.filter((item) => item.course_id === course.id); const submissions = state.submissions.filter((item) => activities.some((activity) => activity.id === item.activity_id)); const graded = submissions.filter((item) => item.grade != null); const average = graded.length ? Math.round(graded.reduce((sum, item) => sum + Number(item.grade), 0) / graded.length) : null; return `<article class="card card-pad"><div class="row between"><div><div class="eyebrow">${esc(course.category || "Course")}</div><h3 style="margin-top:4px">${esc(course.title)}</h3></div><button class="bookmark-button ${isBookmarked("course", course.id) ? "active" : ""}" style="position:static" data-action="open-course" data-id="${course.id}" aria-label="Open course">${icon("arrow", 16)}</button></div><div class="course-progress">${progressBar(course.id)}</div><div class="grid three" style="gap:9px;margin-top:18px"><div><span class="muted" style="font-size:10px">Lessons</span><strong style="display:block;font:800 18px Manrope">${completedLessonCount(course.id)}/${lessons.length}</strong></div><div><span class="muted" style="font-size:10px">Submitted</span><strong style="display:block;font:800 18px Manrope">${submissions.length}/${activities.length}</strong></div><div><span class="muted" style="font-size:10px">Average</span><strong style="display:block;font:800 18px Manrope">${average == null ? "—" : `${average}%`}</strong></div></div>${graded.length ? `<div class="section-head" style="margin:20px 0 8px"><h4>Recent grades</h4></div>${graded.slice(-3).reverse().map((submission) => { const activity = activityById(submission.activity_id); return `<div class="row between" style="padding:8px 0;border-top:1px solid var(--line);font-size:12px"><span>${esc(activity?.title || "Activity")}</span><strong>${esc(submission.grade)}/${esc(activity?.max_points || 100)}</strong></div>`; }).join("")}` : ""}</article>`; }).join("")}</div>` : emptyState("progress", "No progress to show", "Enroll in a course and complete lessons to start tracking your learning.")}`;
}

function renderBookmarks() {
  const items = [];
  for (const bookmark of state.bookmarks) {
    if (bookmark.course_id) items.push({ type: "course", id: bookmark.course_id, title: courseById(bookmark.course_id)?.title || "Course", subtitle: "Course", action: "open-course", iconName: "courses" });
    if (bookmark.lesson_id) {
      for (const course of state.courses) {
        const lesson = course.lms_lessons?.find((item) => item.id === bookmark.lesson_id);
        if (lesson) items.push({ type: "lesson", id: lesson.id, title: lesson.title, subtitle: `${course.title} · Lesson ${lesson.position}`, action: "open-lesson", courseId: course.id, iconName: "book" });
      }
    }
    if (bookmark.subject_id) { const subject = subjectById(bookmark.subject_id); if (subject) items.push({ type: "subject", id: subject.id, title: subject.title, subtitle: courseById(subject.course_id)?.title || "Subject", action: "view-subject-materials", iconName: "subjects" }); }
    if (bookmark.material_id) { const material = state.materials.find((item) => item.id === bookmark.material_id); if (material) items.push({ type: "material", id: material.id, title: material.title, subtitle: "Learning material", action: "preview-material", iconName: materialIcon(material) }); }
  }
  return `
    ${pageHead("Bookmarks", "Your saved courses, lessons, subjects, and materials — one click away.")}
    ${items.length ? `<div class="card list-card">${items.map((item) => `<div class="list-row"><div class="list-icon">${icon(item.iconName, 18)}</div><div class="list-main"><strong>${esc(item.title)}</strong><p>${esc(item.subtitle)}</p></div><button class="btn small secondary" data-action="${item.action}" data-id="${item.id}" ${item.courseId ? `data-course="${item.courseId}"` : ""}>Open ${icon("arrow", 13)}</button><button class="icon-button" style="width:34px;height:34px" data-action="toggle-bookmark" data-type="${item.type}" data-id="${item.id}" aria-label="Remove bookmark">${icon("close", 15)}</button></div>`).join("")}</div>` : emptyState("bookmarks", "No bookmarks yet", "Save useful courses, lessons, subjects, and materials to find them quickly later.", `<button class="btn" data-action="nav" data-view="courses">Browse courses</button>`)}`;
}

function renderNotifications() {
  const unread = state.notifications.filter((item) => !item.read_at).length;
  return `
    ${pageHead("Notifications", "New materials, announcements, deadlines, and assignment updates.", unread ? `<button class="btn secondary" data-action="mark-all-read">${icon("check", 15)} Mark all as read</button>` : "")}
    ${state.notifications.length ? `<div class="card list-card">${state.notifications.map((item) => `<div class="list-row" style="${item.read_at ? "opacity:.68" : ""}"><div class="list-icon ${item.read_at ? "" : "blue"}">${icon(item.read_at ? "bell" : "notifications", 18)}</div><div class="list-main"><strong>${esc(item.title)}</strong><p>${esc(item.body || item.message || "")}</p><span class="muted" style="font-size:10px">${formatDateTime(item.created_at)}</span></div>${!item.read_at ? `<button class="btn small secondary" data-action="mark-read" data-id="${item.id}">Mark read</button>` : ""}</div>`).join("")}</div>` : emptyState("notifications", "You are all caught up", "New notifications will appear here when there is something important to know.")}`;
}

function renderProfile() {
  const profile = state.profile || {};
  return `
    ${pageHead("Profile & account settings", "Keep your academic information up to date so your workspace stays relevant.")}
    <div class="profile-layout">
      <aside class="card profile-card"><div class="avatar large">${esc(initials(displayName()))}</div><h2>${esc(displayName())}</h2><p class="muted" style="font-size:12px;overflow-wrap:anywhere">${esc(state.user.email)}</p><span class="badge">${esc(profile.role || "student")}</span><div class="profile-menu"><button class="active" data-action="profile-section" data-section="details">${icon("profile", 16)} Personal details</button><button data-action="profile-section" data-section="academic">${icon("courses", 16)} Academic information</button><button data-action="profile-section" data-section="security">${icon("shield", 16)} Account security</button></div><button class="btn secondary block" style="margin-top:20px" data-action="signout">${icon("logout", 15)} Sign out</button></aside>
      <section class="card card-pad"><form data-form="profile"><div class="section-head" style="margin-bottom:18px"><div><h2>Personal details</h2><p>This information is visible in your learning workspace.</p></div></div><div class="form-grid"><div class="field"><label for="profileName">Full name</label><input id="profileName" name="full_name" value="${esc(profile.full_name || "")}" required placeholder="Your full name"></div><div class="field"><label for="profileEmail">Email</label><input id="profileEmail" value="${esc(state.user.email)}" disabled></div><div class="field full"><label for="profileUniversity">University</label><input id="profileUniversity" name="university" value="${esc(profile.university || "Quezon City University")}" placeholder="University"></div></div><div class="section-head" style="margin:24px 0 18px"><div><h2>Academic information</h2><p>Used to personalize your courses and subjects.</p></div></div><div class="form-grid"><div class="field full"><label for="profileProgram">Program / course</label><input id="profileProgram" name="program" value="${esc(profile.program || "")}" placeholder="e.g. BS Information Technology"></div><div class="field"><label for="profileYear">Year level</label><select id="profileYear" name="year_level">${["", "First Year", "Second Year", "Third Year", "Fourth Year", "Fifth Year"].map((value) => `<option value="${value}" ${profile.year_level === value ? "selected" : ""}>${value || "Select year level"}</option>`).join("")}</select></div><div class="field"><label for="profileSemester">Semester</label><select id="profileSemester" name="semester">${["", "First Semester", "Second Semester", "Summer"].map((value) => `<option value="${value}" ${profile.semester === value ? "selected" : ""}>${value || "Select semester"}</option>`).join("")}</select></div></div><div class="row" style="margin-top:22px"><button class="btn" type="submit">Save changes ${icon("check", 15)}</button><span class="muted" style="font-size:11px">Your role is managed by authorized administrators.</span></div></form></section>
    </div>`;
}

function renderAdmin() {
  if (!isAdmin()) return emptyState("shield", "Administrator access required", "Your account does not have permission to manage user roles.");
  const counts = {
    student: state.profiles.filter((item) => item.role === "student").length,
    instructor: state.profiles.filter((item) => item.role === "instructor").length,
    admin: state.profiles.filter((item) => item.role === "admin").length
  };
  return `
    ${pageHead("Administration", "Manage platform roles and monitor the academic workspace.", "", "Platform controls")}
    <section class="stats">${statCard("Students", counts.student, "users", "Active learner accounts")}${statCard("Instructors", counts.instructor, "courses", "Official content managers")}${statCard("Administrators", counts.admin, "shield", "Platform administrators")}${statCard("Courses", state.courses.length, "courses", "Across all universities")}</section>
    <section class="card list-card" style="margin-top:20px">
      <div class="section-head" style="padding:20px 20px 0"><div><h2>User roles</h2><p>Promote trusted instructors or administrators. Your own role cannot be changed here.</p></div></div>
      ${state.profiles.length ? state.profiles.map((item) => `<div class="list-row"><div class="avatar">${esc(initials(item.full_name || item.id))}</div><div class="list-main"><strong>${esc(item.full_name || "Unnamed user")}</strong><p>${esc([item.university, item.program].filter(Boolean).join(" · ") || "No academic details")}</p><span class="muted" style="font-size:10px">ID ${esc(item.id)}</span></div><div class="list-side"><span class="badge ${item.role === "admin" ? "amber" : ""}">${esc(item.role)}</span></div>${item.id === state.user.id ? `<span class="muted" style="font-size:11px">Your account</span>` : `<div class="row" style="gap:6px">${["student", "instructor", "admin"].map((role) => `<button class="btn small ${item.role === role ? "" : "secondary"}" data-action="set-role" data-id="${item.id}" data-role="${role}" ${item.role === role ? "disabled" : ""}>${role[0].toUpperCase() + role.slice(1)}</button>`).join("")}</div>`}</div>`).join("") : emptyState("users", "No user profiles yet", "Profiles appear after users sign in or enroll in a course.")}
    </section>`;
}

function renderHelp() {
  const faqs = [
    ["How do I join a course?", "Ask your instructor for a private join code. Open My courses, enter the code in Join a private course, and submit. Only your enrolled or owned courses are visible; there is no public course catalog."],
    ["Can I upload material that is not in the LMS?", "Yes. Open Materials and select Upload material. Choose a course or personal subject, add a title and description, then upload a supported file or add an external link."],
    ["How does global search work?", "Use the search bar in the sidebar or top bar, or press Ctrl+K. Search across course titles, lesson content, subjects, activities, material names, and indexed text from supported PDF, DOCX, Markdown, CSV, and plain-text uploads."],
    ["Who can edit official course content?", "Instructors can manage courses they own. Students can create personal subjects and upload personal materials without changing official course content. Administrators can manage user roles from the Administration page."],
    ["Where do I see my grades?", "Open Progress & grades to see completed lessons, submission status, and grades provided by authorized instructors."],
    ["How do I get help?", "Use Report an issue to open the project's GitHub issue page. Copy the diagnostic summary and include it with a clear description, the page, and the steps that caused the problem."]
  ];
  return `
    ${pageHead("Help & support", "Quick answers for common tasks, plus a direct way to get help.", `<div class="row"><a class="btn secondary" href="how-to.html" target="_blank" rel="noopener">${icon("book", 16)} Full user guide</a><a class="btn" href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b/issues" target="_blank" rel="noopener">${icon("help", 16)} Report an issue</a></div>`)}
    <div class="grid two"><section class="card card-pad"><div class="eyebrow">Getting started</div><h2 style="margin:5px 0 18px">Frequently asked questions</h2>${faqs.map(([question, answer], index) => `<details class="help-item" ${index === 0 ? "open" : ""}><summary class="help-question">${esc(question)}${icon("down", 16)}</summary><div class="help-answer">${esc(answer)}</div></details>`).join("")}</section><aside class="stack"><section class="card card-pad"><span class="list-icon">${icon("search", 19)}</span><h3 style="margin-top:15px">Find it faster</h3><p class="muted" style="margin-top:7px;line-height:1.7">If you remember part of a lesson, assignment, or file name, global search can take you directly there.</p><button class="btn secondary block" style="margin-top:16px" data-action="open-search">${icon("search", 15)} Open global search</button></section><section class="card card-pad"><span class="list-icon blue">${icon("shield", 19)}</span><h3 style="margin-top:15px">Your data stays protected</h3><p class="muted" style="margin-top:7px;line-height:1.7">Course content and uploads are protected by Supabase Row Level Security. Personal materials remain separate from official course content.</p><button class="btn secondary block" style="margin-top:16px" data-action="copy-diagnostics">${icon("file", 15)} Copy diagnostic summary</button></section></aside></div>`;
}

function openModal(title, body, wide = false) {
  $("#modalRoot").innerHTML = `<div class="modal-back" data-action="modal-backdrop"><section class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="modal-head"><h2>${esc(title)}</h2><button class="icon-button" style="width:34px;height:34px" data-action="close-modal" aria-label="Close dialog">${icon("close", 16)}</button></header><div class="modal-body">${body}</div></section></div>`;
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => { const focusable = $(".modal input, .modal textarea, .modal select") || $(".modal button"); focusable?.focus(); });
}

function closeModal() {
  $("#modalRoot").innerHTML = "";
  document.body.style.overflow = "";
  state.selectedLesson = null;
}

function courseOptions(selected = "", includeAll = false) {
  return `${includeAll ? '<option value="">All courses</option>' : ""}${state.courses.map((course) => `<option value="${course.id}" ${selected === course.id ? "selected" : ""}>${esc(course.title)}</option>`).join("")}`;
}

function subjectOptions(courseId = "", selected = "") {
  return state.subjects.filter((subject) => !courseId || subject.course_id === courseId).map((subject) => `<option value="${subject.id}" ${selected === subject.id ? "selected" : ""}>${esc(subject.title)}</option>`).join("");
}

function openCourseForm(id = "") {
  const course = id ? courseById(id) : {};
  openModal(id ? "Edit course" : "Create a course", `<form data-form="course" data-id="${id}"><div class="form-grid"><div class="field full"><label>Course title</label><input name="title" required maxlength="120" value="${esc(course.title || "")}" placeholder="e.g. Introduction to Information Technology"></div><div class="field full"><label>Description</label><textarea name="description" placeholder="What will students learn?">${esc(course.description || "")}</textarea></div><div class="field"><label>Category</label><input name="category" value="${esc(course.category || "General")}" placeholder="Technology"></div><div class="field"><label>Level</label><select name="level">${["Beginner", "Intermediate", "Advanced", "All levels"].map((level) => `<option ${course.level === level ? "selected" : ""}>${level}</option>`).join("")}</select></div><div class="field full"><label>University</label><input name="university" value="${esc(course.university || "Quezon City University")}"></div><div class="field full"><label>Join code</label><input name="join_code" value="${esc(course.join_code || "")}" minlength="8" maxlength="16" pattern="[A-Za-z0-9]{8,16}" autocomplete="off" placeholder="Automatic if left blank" style="text-transform:uppercase"><small>Share this code only with your students.</small></div><div class="field"><label>College / department</label><input name="department" value="${esc(course.department || "")}" placeholder="College of Engineering"></div><div class="field"><label>Program / course</label><input name="program" value="${esc(course.program || "")}" placeholder="BS Information Technology"></div><div class="field"><label>Year level</label><select name="year_level">${["", "First Year", "Second Year", "Third Year", "Fourth Year", "Fifth Year"].map((value) => `<option value="${value}" ${course.year_level === value ? "selected" : ""}>${value || "All year levels"}</option>`).join("")}</select></div><div class="field"><label>Semester</label><select name="semester">${["", "First Semester", "Second Semester", "Summer"].map((value) => `<option value="${value}" ${course.semester === value ? "selected" : ""}>${value || "All semesters"}</option>`).join("")}</select></div></div><label class="checkbox-row"><input type="checkbox" name="is_published" ${course.is_published !== false ? "checked" : ""}> Allow students to join with the course code</label><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">${id ? "Save changes" : "Create course"}</button></div></form>`);
}

function openSubjectForm(courseId = "") {
  openModal("Add subject", `<form data-form="subject"><div class="field"><label>Course</label><select name="course_id" required>${courseOptions(courseId)}</select></div><div class="form-grid"><div class="field"><label>Subject title</label><input name="title" required placeholder="e.g. Database Management"></div><div class="field"><label>Subject code</label><input name="code" placeholder="e.g. IT 302"></div></div><div class="field"><label>Description</label><textarea name="description" placeholder="Topics, learning objectives, or notes"></textarea></div><div class="form-grid"><div class="field"><label>Year level</label><select name="year_level">${["", "First Year", "Second Year", "Third Year", "Fourth Year", "Fifth Year"].map((value) => `<option value="${value}">${value || "Not specified"}</option>`).join("")}</select></div><div class="field"><label>Semester</label><select name="semester">${["", "First Semester", "Second Semester", "Summer"].map((value) => `<option value="${value}">${value || "Not specified"}</option>`).join("")}</select></div></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Add subject</button></div></form>`);
}

function openLessonForm(courseId) {
  const course = courseById(courseId);
  openModal("Add lesson", `<form data-form="lesson" data-course="${courseId}"><div class="field"><label>Lesson title</label><input name="title" required placeholder="Lesson title"></div><div class="field"><label>Lesson content</label><textarea name="content" required placeholder="Write lesson notes, instructions, or learning material"></textarea></div><div class="form-grid"><div class="field"><label>Position</label><input name="position" type="number" min="1" value="${lessonCount(courseId) + 1}" required></div><div class="field"><label>Duration (minutes)</label><input name="duration_minutes" type="number" min="0" value="15"></div></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Save lesson</button></div></form>`);
}

function openMaterialForm() {
  openModal("Upload learning material", `<form data-form="material"><div class="form-grid"><div class="field"><label>Course</label><select name="course_id" id="materialCourseSelect" required>${state.courses.filter((course) => isEnrolled(course.id) || canManage(course.id)).map((course) => `<option value="${course.id}">${esc(course.title)}</option>`).join("")}</select></div><div class="field"><label>Subject (optional)</label><select name="subject_id" id="materialSubjectSelect"><option value="">No subject</option></select></div></div><div class="field"><label>Title</label><input name="title" required placeholder="Material title"></div><div class="field"><label>Description</label><textarea name="description" placeholder="What is this resource about?"></textarea></div><div class="form-grid"><div class="field"><label>Material type</label><select name="material_type">${["pdf", "document", "presentation", "image", "text", "module", "activity", "reference", "link", "other"].map((type) => `<option value="${type}">${type[0].toUpperCase() + type.slice(1)}</option>`).join("")}</select></div><div class="field"><label>External URL (optional)</label><input name="external_url" type="url" placeholder="https://…"></div></div><div class="field"><label>File (optional)</label><input name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif"><small>Maximum 20 MB. Files are stored privately in Supabase Storage.</small></div><label class="checkbox-row"><input type="checkbox" name="is_personal" checked> Keep as a personal resource</label><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">${icon("upload", 15)} Upload material</button></div></form>`, true);
  updateSubjectOptions($("#materialCourseSelect").value);
}

function updateSubjectOptions(courseId) {
  const select = $("#materialSubjectSelect");
  if (!select) return;
  select.innerHTML = `<option value="">No subject</option>${subjectOptions(courseId)}`;
}

function openActivityForm() {
  openModal("Create activity", `<form data-form="activity"><div class="form-grid"><div class="field"><label>Course</label><select name="course_id" required>${state.courses.filter((course) => canManage(course.id)).map((course) => `<option value="${course.id}">${esc(course.title)}</option>`).join("")}</select></div><div class="field"><label>Subject (optional)</label><select name="subject_id"><option value="">No subject</option></select></div></div><div class="field"><label>Title</label><input name="title" required placeholder="Activity or assignment title"></div><div class="field"><label>Instructions</label><textarea name="description" required placeholder="Instructions and requirements"></textarea></div><div class="form-grid"><div class="field"><label>Deadline</label><input name="due_at" type="datetime-local" required></div><div class="field"><label>Maximum score</label><input name="max_points" type="number" min="1" value="100" required></div></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Create activity</button></div></form>`);
}

function openAnnouncementForm() {
  openModal("Post announcement", `<form data-form="announcement"><div class="field"><label>Course</label><select name="course_id" required>${state.courses.filter((course) => canManage(course.id)).map((course) => `<option value="${course.id}">${esc(course.title)}</option>`).join("")}</select></div><div class="field"><label>Title</label><input name="title" required placeholder="Announcement title"></div><div class="field"><label>Message</label><textarea name="content" required placeholder="Write the course update"></textarea></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Post announcement</button></div></form>`);
}

function openEventForm() {
  const localNow = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal("Add calendar event", `<form data-form="event"><div class="field"><label>Title</label><input name="title" required placeholder="Exam, reminder, or academic event"></div><div class="field"><label>Description</label><textarea name="description" placeholder="Event details"></textarea></div><div class="form-grid"><div class="field"><label>Starts at</label><input name="starts_at" type="datetime-local" value="${localNow}" required></div><div class="field"><label>Ends at (optional)</label><input name="ends_at" type="datetime-local"></div></div><div class="field"><label>Course (optional)</label><select name="course_id"><option value="">Personal event</option>${state.courses.filter((course) => canManage(course.id)).map((course) => `<option value="${course.id}">${esc(course.title)}</option>`).join("")}</select></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Add event</button></div></form>`);
}

function submissionStudentName(studentId) {
  if (studentId === state.user?.id) return displayName();
  return state.profiles.find((profile) => profile.id === studentId)?.full_name || `Student ${studentId.slice(0, 8)}`;
}

function openReviewActivity(activityId) {
  const activity = activityById(activityId);
  if (!activity || !canManage(activity.course_id)) return;
  const submissions = activitySubmissions(activityId).sort((a, b) => new Date(b.submitted_at || b.created_at) - new Date(a.submitted_at || a.created_at));
  const body = submissions.length ? submissions.map((submission) => `<article class="card card-pad" style="margin-bottom:12px"><div class="row between"><div><strong>${esc(submissionStudentName(submission.student_id))}</strong><p class="muted" style="font-size:11px;margin-top:3px">${submission.submitted_at ? formatDateTime(submission.submitted_at) : "Not submitted"}</p></div><span class="badge ${submission.grade != null ? "" : "amber"}">${submission.grade != null ? "Graded" : esc(submission.status)}</span></div><p style="white-space:pre-wrap;line-height:1.7;margin-top:14px">${esc(submission.content || "No text submission.")}</p>${submission.grade != null || submission.feedback ? `<div class="notice" style="margin-top:14px;margin-bottom:0">${icon("award", 17)}<span>${submission.grade != null ? `Grade: <strong>${esc(submission.grade)} / ${esc(activity.max_points || 100)}</strong>` : "Feedback provided"}${submission.feedback ? `<br>${esc(submission.feedback)}` : ""}</span></div>` : ""}<div class="modal-actions"><button class="btn small" data-action="grade-submission" data-id="${submission.id}">${icon("edit", 14)} ${submission.grade != null ? "Update grade" : "Grade submission"}</button></div></article>`).join("") : emptyState("activities", "No submissions yet", "Student responses will appear here for review and grading.");
  openModal(`Review: ${activity.title}`, `<div class="notice">${icon("clock", 17)}<span><strong>${esc(courseById(activity.course_id)?.title || "Course activity")}</strong><br>Due ${formatDateTime(activity.due_at)} · Maximum ${esc(activity.max_points || 100)} points</span></div><p class="muted" style="white-space:pre-wrap;line-height:1.7;margin:16px 0 20px">${esc(activity.description || "")}</p>${body}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">Close</button></div>`, true);
}

function openGradeForm(submissionId) {
  const submission = state.submissions.find((item) => item.id === submissionId);
  const activity = submission ? activityById(submission.activity_id) : null;
  if (!submission || !activity || !canManage(activity.course_id)) return;
  openModal(`Grade: ${activity.title}`, `<p class="muted" style="margin-bottom:18px">${esc(submissionStudentName(submission.student_id))}</p><form data-form="grade" data-id="${submission.id}"><div class="field"><label for="gradeScore">Grade</label><input id="gradeScore" name="grade" type="number" min="0" max="${esc(activity.max_points || 100)}" step="0.01" value="${submission.grade ?? ""}" required placeholder="Score out of ${esc(activity.max_points || 100)}"></div><div class="field"><label for="gradeFeedback">Feedback</label><textarea id="gradeFeedback" name="feedback" placeholder="Optional feedback for the student">${esc(submission.feedback || "")}</textarea></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="review-activity" data-id="${activity.id}">Back</button><button class="btn" type="submit">Save grade ${icon("check", 15)}</button></div></form>`);
}

function openSubmissionForm(activityId) {
  const activity = activityById(activityId);
  if (!activity) return;
  if (canManage(activity.course_id)) return openReviewActivity(activityId);
  const submission = submissionFor(activityId);
  const details = `<div class="notice"><span>${icon("clock", 17)}<span><strong>${esc(activity.title)}</strong><br>Due ${formatDateTime(activity.due_at)}</span></span></div><p class="muted" style="white-space:pre-wrap;line-height:1.7;margin-bottom:20px">${esc(activity.description || "")}</p>`;
  if (submission && submission.grade != null) {
    openModal("Your graded submission", `${details}<div class="card card-pad"><div class="row between"><span class="badge">Graded</span><span class="muted" style="font-size:11px">${formatDateTime(submission.graded_at || submission.submitted_at)}</span></div><p style="margin-top:16px;white-space:pre-wrap">${esc(submission.content || "No text submission.")}</p><div class="notice" style="margin-top:18px;margin-bottom:0">${icon("award", 17)}<span>Grade: <strong>${esc(submission.grade)} / ${esc(activity.max_points || 100)}</strong>${submission.feedback ? `<br>${esc(submission.feedback)}` : ""}</span></div></div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Close</button></div>`);
    return;
  }
  if (submission) {
    openModal("Update your submission", `${details}<form data-form="submission" data-id="${activityId}"><div class="field"><label>Your answer / submission notes</label><textarea name="content" required placeholder="Write your response or describe your submission">${esc(submission.content || "")}</textarea></div><p class="muted" style="font-size:11px">You can update this response until it is graded.</p><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Update submission</button></div></form>`);
    return;
  }
  openModal("Submit activity", `${details}<form data-form="submission" data-id="${activityId}"><div class="field"><label>Your answer / submission notes</label><textarea name="content" required placeholder="Write your response or describe your submission"></textarea></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancel</button><button class="btn" type="submit">Submit activity</button></div></form>`);
}

function highlight(text, query) {
  const safe = esc(text);
  if (!query.trim()) return safe;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return safe.replace(new RegExp(`(${escaped})`, "ig"), "<mark>$1</mark>");
}

function openSearch() {
  const previousFocus = document.activeElement;
  $("#modalRoot").innerHTML = `<div class="search-overlay" data-action="search-backdrop"><section class="search-dialog" role="dialog" aria-modal="true" aria-label="Global search"><div class="search-input-wrap">${icon("search", 21)}<input id="globalSearchInput" value="${esc(state.searchQuery)}" placeholder="Search courses, lessons, subjects, materials, activities…" autocomplete="off"><button class="icon-button" style="width:32px;height:32px" data-action="close-search" aria-label="Close search">${icon("close", 16)}</button></div><div class="toolbar" style="padding:12px 16px 0;margin-bottom:0">${["all", "course", "lesson", "subject", "material", "activity"].map((type) => `<button class="tab ${state.searchType === type ? "active" : ""}" data-action="search-type" data-type="${type}">${type === "all" ? "Everything" : type[0].toUpperCase() + type.slice(1)}</button>`).join("")}</div><div class="search-body" id="searchResults"></div></section></div>`;
  document.body.style.overflow = "hidden";
  renderSearchResults();
  requestAnimationFrame(() => { $("#globalSearchInput")?.focus(); $("#globalSearchInput")?.select(); });
  $("#modalRoot").dataset.previousFocus = previousFocus?.id || "";
}

function closeSearch() {
  $("#modalRoot").innerHTML = "";
  document.body.style.overflow = "";
  state.searchQuery = "";
  state.searchResults = [];
}

function searchItems(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const items = [];
  const matches = (type) => state.searchType === "all" || state.searchType === type;
  if (matches("course")) state.courses.forEach((course) => { if (`${course.title} ${course.description} ${course.category} ${course.university} ${course.program}`.toLowerCase().includes(q)) items.push({ type: "course", id: course.id, title: course.title, subtitle: [course.category, course.university].filter(Boolean).join(" · "), action: "open-course", iconName: "courses" }); });
  if (matches("subject")) state.subjects.forEach((subject) => { if (`${subject.title} ${subject.code} ${subject.description}`.toLowerCase().includes(q)) items.push({ type: "subject", id: subject.id, title: subject.title, subtitle: courseById(subject.course_id)?.title || "Subject", action: "view-subject-materials", iconName: "subjects" }); });
  if (matches("material")) state.materials.forEach((material) => { if (`${material.title} ${material.description} ${material.content_text || ""}`.toLowerCase().includes(q)) items.push({ type: "material", id: material.id, title: material.title, subtitle: material.content_text?.toLowerCase().includes(q) ? "Match found in document content" : "Learning material", action: "preview-material", iconName: materialIcon(material) }); });
  if (matches("activity")) state.activities.forEach((activity) => { if (`${activity.title} ${activity.description}`.toLowerCase().includes(q)) items.push({ type: "activity", id: activity.id, title: activity.title, subtitle: courseById(activity.course_id)?.title || "Activity", action: canManage(activity.course_id) ? "review-activity" : "submit-activity", iconName: "activities" }); });
  if (matches("lesson")) state.courses.forEach((course) => (course.lms_lessons || []).forEach((lesson) => { if (`${lesson.title} ${lesson.content}`.toLowerCase().includes(q)) items.push({ type: "lesson", id: lesson.id, title: lesson.title, subtitle: `${course.title} · Lesson ${lesson.position}`, action: "open-lesson", courseId: course.id, iconName: "book" }); }));
  return items.slice(0, 40);
}

function renderSearchResults() {
  const root = $("#searchResults");
  if (!root) return;
  state.searchResults = searchItems(state.searchQuery);
  state.searchIndex = Math.min(state.searchIndex, Math.max(0, state.searchResults.length - 1));
  if (!state.searchQuery.trim()) {
    root.innerHTML = state.recentSearches.length ? `<div class="search-group-label">Recent searches</div>${state.recentSearches.map((query) => `<button class="search-result" data-action="recent-search" data-query="${esc(query)}">${icon("clock", 17)}<span><strong>${esc(query)}</strong><span>Search again</span></span></button>`).join("")}` : `<div class="search-empty">Start typing to search your entire learning workspace.<br><span style="font-size:11px">Try “database”, “lesson 3”, or “HTML forms”.</span></div>`;
    return;
  }
  if (!state.searchResults.length) {
    root.innerHTML = `<div class="search-empty">No results for “${esc(state.searchQuery)}”.<br><span style="font-size:11px">Try a shorter keyword or a different filter.</span></div>`;
    return;
  }
  const groups = ["course", "lesson", "subject", "material", "activity"];
  root.innerHTML = groups.map((type) => {
    const items = state.searchResults.filter((item) => item.type === type);
    if (!items.length) return "";
    return `<div class="search-group-label">${type === "material" ? "Materials" : type === "activity" ? "Activities" : type[0].toUpperCase() + type.slice(1) + "s"}</div>${items.map((item) => { const index = state.searchResults.indexOf(item); return `<button class="search-result ${index === state.searchIndex ? "selected" : ""}" data-action="search-result" data-index="${index}"><span class="list-icon" style="width:34px;height:34px">${icon(item.iconName, 16)}</span><span><strong>${highlight(item.title, state.searchQuery)}</strong><span>${esc(item.subtitle)}</span></span>${icon("arrow", 15)}</button>`; }).join("")}`;
  }).join("");
}

async function loadWorkspace() {
  if (!state.user) return;
  const userId = state.user.id;
  const requestId = ++workspaceRequest;
  const isCurrent = () => state.user?.id === userId && workspaceRequest === requestId;
  state.loading = true;
  state.loadErrors = [];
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
  if (!isCurrent()) return;
  const [profile, courses, enrollments, subjects, materials, bookmarks, announcements, events, notifications, activities, progress] = results;
  const assign = (result, key, valueKey = "data") => {
    if (result.status === "fulfilled" && !result.value.error) state[key] = result.value[valueKey] || [];
    else if (result.status === "fulfilled") state.loadErrors.push(result.value.error);
    else state.loadErrors.push(result.reason);
  };
  assign(profile, "profile");
  state.profile = state.profile && !Array.isArray(state.profile) ? state.profile : null;
  assign(courses, "courses");
  assign(enrollments, "enrollments");
  assign(subjects, "subjects");
  assign(materials, "materials");
  assign(bookmarks, "bookmarks");
  assign(announcements, "announcements");
  assign(events, "events");
  assign(notifications, "notifications");
  assign(activities, "activities");
  assign(progress, "progress");
  if (!state.profile) {
    const { data, error } = await db.from("lms_profiles").upsert({ id: userId, full_name: state.user.email?.split("@")[0] || "Student", role: "student" }, { onConflict: "id" }).select().maybeSingle();
    if (!isCurrent()) return;
    if (!error) state.profile = data;
    else state.loadErrors.push(error);
  }
  let submissionQuery = db.from("lms_submissions").select("*").order("submitted_at", { ascending: false });
  if (!isSubmissionReviewer()) submissionQuery = submissionQuery.eq("student_id", userId);
  const { data: submissionData, error: submissionError } = await submissionQuery;
  if (!isCurrent()) return;
  if (submissionError) state.loadErrors.push(submissionError);
  else state.submissions = submissionData || [];
  if (isAdmin()) {
    const { data, error } = await db.from("lms_profiles").select("*").order("created_at");
    if (!isCurrent()) return;
    if (!error) state.profiles = data || [];
    else state.loadErrors.push(error);
  } else if (isSubmissionReviewer()) {
    const studentIds = [...new Set(state.submissions.map((submission) => submission.student_id))];
    const { data, error } = studentIds.length
      ? await db.from("lms_profiles").select("*").in("id", studentIds).order("created_at")
      : { data: [], error: null };
    if (!isCurrent()) return;
    if (!error) state.profiles = data || [];
    else state.loadErrors.push(error);
  } else {
    state.profiles = [];
  }
  state.loading = false;
  renderShell();
}

async function refreshWorkspace() {
  await loadWorkspace();
}

async function handleAuth(form) {
  const data = new FormData(form);
  const email = String(data.get("email") || "").trim();
  const password = String(data.get("password") || "");
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  const original = button.innerHTML;
  button.textContent = "Please wait…";
  const result = state.authMode === "signin"
    ? await db.auth.signInWithPassword({ email, password })
    : await db.auth.signUp({ email, password });
  button.disabled = false;
  button.innerHTML = original;
  if (result.error) {
    $("#authMessage").innerHTML = `<div class="notice error">${icon("close", 17)}<span>${esc(result.error.message)}</span></div>`;
    return;
  }
  if (state.authMode === "signup" && !result.data.session) {
    state.authMode = "signin";
    openAuthModal("Account created. Check your email to confirm, then sign in.");
    return;
  }
  switchWorkspaceUser(result.data.user);
  state.view = "dashboard";
  closeModal();
  await loadWorkspace();
}

async function handleCourse(form) {
  if (!form.dataset.id && !canCreateCourse()) return showError("Only instructors and administrators can create official courses.");
  const id = form.dataset.id || "";
  const data = new FormData(form);
  const payload = {
    title: String(data.get("title") || "").trim(),
    description: String(data.get("description") || "").trim(),
    category: String(data.get("category") || "").trim() || "General",
    level: String(data.get("level") || "Beginner"),
    university: String(data.get("university") || "").trim(),
    department: String(data.get("department") || "").trim(),
    program: String(data.get("program") || "").trim(),
    year_level: String(data.get("year_level") || ""),
    semester: String(data.get("semester") || ""),
    is_published: data.get("is_published") === "on"
  };
  if (!payload.title) return showError("Enter a course title.");
  const joinCode = String(data.get("join_code") || "").trim().toUpperCase();
  if (joinCode && !/^[A-Z0-9]{8,16}$/.test(joinCode)) return showError("The join code must contain 8–16 letters or numbers.");
  if (joinCode) payload.join_code = joinCode;
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  let result;
  if (id) {
    const updateQuery = db.from("lms_courses").update(payload).eq("id", id);
    result = await (isAdmin() ? updateQuery : updateQuery.eq("instructor_id", state.user.id));
  } else {
    result = await db.from("lms_courses").insert({ ...payload, instructor_id: state.user.id }).select().single();
  }
  button.disabled = false;
  if (result.error) return showError(result.error.code === "23505" ? "That join code is already in use. Choose another code." : result.error.message);
  closeModal();
  toast(id ? "Course updated" : "Course created");
  await refreshWorkspace();
}

async function handleSubject(form) {
  const data = new FormData(form);
  const payload = {
    course_id: String(data.get("course_id") || ""),
    title: String(data.get("title") || "").trim(),
    code: String(data.get("code") || "").trim() || null,
    description: String(data.get("description") || "").trim(),
    year_level: String(data.get("year_level") || ""),
    semester: String(data.get("semester") || ""),
    position: state.subjects.filter((item) => item.course_id === data.get("course_id")).length + 1,
    created_by: state.user.id,
    is_personal: !canManage(String(data.get("course_id") || ""))
  };
  const { error } = await db.from("lms_subjects").insert(payload);
  if (error) return showError(error.message);
  closeModal();
  toast("Subject added");
  await refreshWorkspace();
}

async function handleLesson(form) {
  const data = new FormData(form);
  const courseId = form.dataset.course;
  const payload = {
    course_id: courseId,
    title: String(data.get("title") || "").trim(),
    content: String(data.get("content") || "").trim(),
    position: Number(data.get("position")) || lessonCount(courseId) + 1,
    duration_minutes: Number(data.get("duration_minutes")) || 0,
    is_preview: false
  };
  const { error } = await db.from("lms_lessons").insert(payload);
  if (error) return showError(error.message);
  closeModal();
  toast("Lesson saved");
  await refreshWorkspace();
}

function detectMaterialType(file) {
  if (!file) return "other";
  const extension = file.name.split(".").pop().toLowerCase();
  if (extension === "pdf") return "pdf";
  if (["doc", "docx", "odt"].includes(extension)) return "document";
  if (["ppt", "pptx"].includes(extension)) return "presentation";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension)) return "image";
  if (["txt", "md"].includes(extension)) return "text";
  return "other";
}

function normalizeIndexedText(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 500000);
}

async function extractMaterialText(file) {
  if (!file?.name) return "";
  const extension = file.name.split(".").pop().toLowerCase();
  try {
    if (["txt", "md", "csv"].includes(extension)) {
      return normalizeIndexedText(await file.slice(0, 5 * 1024 * 1024).text());
    }
    if (extension === "pdf" && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const pages = [];
      for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 100); pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.map((item) => item.str || "").join(" "));
      }
      return normalizeIndexedText(pages.join(" "));
    }
    if (extension === "docx" && window.mammoth) {
      const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return normalizeIndexedText(result.value);
    }
  } catch {
    return "";
  }
  return "";
}

async function uploadStorageFile(file, courseId, isPersonal) {
  if (!file?.name) return null;
  if (file.size > 20 * 1024 * 1024) throw new Error("File exceeds the 20 MB upload limit.");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120);
  const visibility = isPersonal ? "personal" : "official";
  const path = `${courseId}/${state.user.id}/${visibility}/${uid()}-${safeName}`;
  const { error } = await db.storage.from("lms-materials").upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) throw error;
  return path;
}

async function handleMaterial(form) {
  const data = new FormData(form);
  const file = data.get("file");
  const externalUrl = String(data.get("external_url") || "").trim();
  if (!file?.name && !externalUrl) return showError("Choose a file or enter an external URL.");
  if (externalUrl) {
    try {
      const url = new URL(externalUrl);
      if (!["http:", "https:"].includes(url.protocol)) return showError("Only HTTP and HTTPS links are allowed.");
    } catch {
      return showError("Enter a valid HTTP or HTTPS URL, including the full domain.");
    }
  }
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  button.innerHTML = `${icon("upload", 15)} Uploading…`;
  let storagePath = null;
  try {
    const courseId = String(data.get("course_id") || "");
    const isPersonal = data.get("is_personal") === "on";
    const contentText = await extractMaterialText(file);
    storagePath = await uploadStorageFile(file, courseId, isPersonal);
    const payload = {
      course_id: courseId,
      subject_id: String(data.get("subject_id") || "") || null,
      uploaded_by: state.user.id,
      title: String(data.get("title") || "").trim(),
      description: String(data.get("description") || "").trim(),
      material_type: file?.name ? detectMaterialType(file) : String(data.get("material_type") || "link"),
      storage_path: storagePath,
      external_url: externalUrl || null,
      is_personal: isPersonal,
      content_text: contentText || null
    };
    const { error } = await db.from("lms_materials").insert(payload);
    if (error) throw error;
    closeModal();
    toast("Material uploaded");
    await refreshWorkspace();
  } catch (error) {
    if (storagePath) await db.storage.from("lms-materials").remove([storagePath]);
    showError(error.message);
    button.disabled = false;
    button.innerHTML = `${icon("upload", 15)} Upload material`;
  }
}

async function signedMaterialUrl(material) {
  if (material.external_url) {
    const url = new URL(material.external_url);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS links are allowed.");
    return url.href;
  }
  if (!material.storage_path) return null;
  const { data, error } = await db.storage.from("lms-materials").createSignedUrl(material.storage_path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

async function previewMaterial(id) {
  const material = state.materials.find((item) => item.id === id);
  if (!material) return;
  try {
    const url = await signedMaterialUrl(material);
    if (!url) return showError("This material has no downloadable file.");
    const body = material.material_type === "image"
      ? `<img src="${esc(url)}" alt="${esc(material.title)}" style="display:block;max-width:100%;max-height:65vh;margin:auto;border-radius:10px">`
      : material.material_type === "pdf"
        ? `<iframe src="${esc(url)}" title="${esc(material.title)}" style="width:100%;height:65vh;border:0;border-radius:10px"></iframe>`
        : `<div class="empty"><div class="empty-icon">${icon(materialIcon(material), 24)}</div><h3>${esc(material.title)}</h3><p>${esc(material.description || "This file can be downloaded for offline use.")}</p><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${icon("download", 15)} Open file</a></div>`;
    openModal(material.title, `${body}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">Close</button><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${icon("download", 15)} Download / open</a></div>`, true);
  } catch (error) { showError(error.message); }
}

async function downloadMaterial(id) {
  const material = state.materials.find((item) => item.id === id);
  if (!material) return;
  try {
    const url = await signedMaterialUrl(material);
    if (!url) return showError("This material has no downloadable file.");
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    anchor.download = material.title || "material";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } catch (error) { showError(error.message); }
}

async function deleteMaterial(id) {
  const material = state.materials.find((item) => item.id === id);
  if (!material || (!isAdmin() && material.uploaded_by !== state.user.id)) return;
  if (!confirm("Delete this material? This cannot be undone.")) return;
  if (material.storage_path) {
    const { error } = await db.storage.from("lms-materials").remove([material.storage_path]);
    if (error) return showError(error.message);
  }
  const deleteQuery = db.from("lms_materials").delete().eq("id", id);
  const { error } = await (isAdmin() ? deleteQuery : deleteQuery.eq("uploaded_by", state.user.id));
  if (error) return showError(error.message);
  toast("Material deleted");
  await refreshWorkspace();
}

async function handleActivity(form) {
  const data = new FormData(form);
  const dueAt = new Date(data.get("due_at"));
  const maxPoints = Number(data.get("max_points"));
  if (Number.isNaN(dueAt.getTime())) return showError("Choose a valid activity deadline.");
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) return showError("Maximum score must be greater than zero.");
  const payload = {
    course_id: String(data.get("course_id") || ""),
    subject_id: String(data.get("subject_id") || "") || null,
    created_by: state.user.id,
    title: String(data.get("title") || "").trim(),
    description: String(data.get("description") || "").trim(),
    due_at: dueAt.toISOString(),
    max_points: maxPoints
  };
  const { error } = await db.from("lms_activities").insert(payload);
  if (error) return showError(error.message);
  closeModal();
  toast("Activity created");
  await refreshWorkspace();
}

async function handleSubmission(form) {
  const data = new FormData(form);
  const activityId = form.dataset.id;
  const activity = activityById(activityId);
  const content = String(data.get("content") || "").trim();
  if (!activity || !content) return showError("Write your response before submitting.");
  const existing = submissionFor(activityId);
  if (existing?.grade != null) return showError("Graded submissions cannot be changed.");
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  const result = existing
    ? await db.from("lms_submissions").update({ content, status: "submitted", submitted_at: new Date().toISOString() }).eq("id", existing.id).eq("student_id", state.user.id)
    : await db.from("lms_submissions").insert({ activity_id: activityId, student_id: state.user.id, content, status: "submitted", submitted_at: new Date().toISOString() });
  button.disabled = false;
  if (result.error) return showError(result.error.message);
  closeModal();
  toast(existing ? "Submission updated" : "Activity submitted");
  await refreshWorkspace();
}

async function handleGrade(form) {
  const submission = state.submissions.find((item) => item.id === form.dataset.id);
  const activity = submission ? activityById(submission.activity_id) : null;
  if (!submission || !activity || !canManage(activity.course_id)) return showError("You are not allowed to grade this submission.");
  const data = new FormData(form);
  const grade = Number(data.get("grade"));
  const maxPoints = Number(activity.max_points || 100);
  const feedback = String(data.get("feedback") || "").trim();
  if (!Number.isFinite(grade) || grade < 0 || grade > maxPoints) return showError(`Enter a grade between 0 and ${maxPoints}.`);
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  const { error } = await db.from("lms_submissions").update({ grade, feedback: feedback || null, status: "graded" }).eq("id", submission.id);
  button.disabled = false;
  if (error) return showError(error.message);
  await db.from("lms_notifications").insert({
    user_id: submission.student_id,
    course_id: activity.course_id,
    created_by: state.user.id,
    title: "Grade posted",
    message: `${activity.title}: ${grade}/${maxPoints}${feedback ? ` — ${feedback}` : ""}`,
    type: "grade"
  });
  closeModal();
  toast("Grade saved");
  await refreshWorkspace();
}

async function handleAnnouncement(form) {
  const data = new FormData(form);
  const { error } = await db.from("lms_announcements").insert({
    course_id: String(data.get("course_id") || ""),
    created_by: state.user.id,
    title: String(data.get("title") || "").trim(),
    content: String(data.get("content") || "").trim()
  });
  if (error) return showError(error.message);
  closeModal();
  toast("Announcement posted");
  await refreshWorkspace();
}

async function handleEvent(form) {
  const data = new FormData(form);
  const courseId = String(data.get("course_id") || "") || null;
  const isCourseEvent = Boolean(courseId && canManage(courseId));
  if (courseId && !isCourseEvent) return showError("Only instructors can add course calendar events. Create a personal reminder instead.");
  const startsAt = new Date(data.get("starts_at"));
  const endsAt = data.get("ends_at") ? new Date(data.get("ends_at")) : null;
  if (Number.isNaN(startsAt.getTime())) return showError("Choose a valid event start date and time.");
  if (endsAt && Number.isNaN(endsAt.getTime())) return showError("Choose a valid event end date and time.");
  if (endsAt && endsAt < startsAt) return showError("Event end time must be after the start time.");
  const { error } = await db.from("lms_calendar_events").insert({
    user_id: isCourseEvent ? null : state.user.id,
    course_id: isCourseEvent ? courseId : null,
    created_by: state.user.id,
    title: String(data.get("title") || "").trim(),
    description: String(data.get("description") || "").trim(),
    starts_at: startsAt.toISOString(),
    ends_at: endsAt ? endsAt.toISOString() : null
  });
  if (error) return showError(error.message);
  closeModal();
  toast("Event added");
  await refreshWorkspace();
}

async function handleProfile(form) {
  const data = new FormData(form);
  const payload = {
    id: state.user.id,
    full_name: String(data.get("full_name") || "").trim(),
    university: String(data.get("university") || "").trim(),
    program: String(data.get("program") || "").trim(),
    year_level: String(data.get("year_level") || ""),
    semester: String(data.get("semester") || "")
  };
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  const { error } = await db.from("lms_profiles").upsert(payload, { onConflict: "id" });
  button.disabled = false;
  if (error) return showError(error.message);
  toast("Profile updated");
  await refreshWorkspace();
}

async function setUserRole(id, role) {
  if (!isAdmin() || id === state.user.id || !["student", "instructor", "admin"].includes(role)) return;
  const { error } = await db.from("lms_profiles").update({ role }).eq("id", id);
  if (error) return showError(error.message);
  toast(`Role updated to ${role}`);
  await refreshWorkspace();
}

async function toggleBookmark(type, id) {
  const existing = state.bookmarks.find((item) => item[`${type}_id`] === id);
  if (existing) {
    const { error } = await db.from("lms_bookmarks").delete().eq("id", existing.id).eq("user_id", state.user.id);
    if (error) return showError(error.message);
    toast("Removed from bookmarks");
  } else {
    const payload = { user_id: state.user.id, course_id: null, lesson_id: null, subject_id: null, material_id: null, [`${type}_id`]: id };
    const { error } = await db.from("lms_bookmarks").insert(payload);
    if (error) return showError(error.message);
    toast("Saved to bookmarks");
  }
  await refreshWorkspace();
}

async function joinCourse(form) {
  const code = String(new FormData(form).get("join_code") || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{8,16}$/.test(code)) return showError("Enter a valid 8–16 character course code.");
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  const { error } = await db.rpc("lms_join_course", { p_join_code: code });
  button.disabled = false;
  if (error) return showError(error.message);
  form.reset();
  state.courseTab = "learning";
  toast("Course joined");
  await refreshWorkspace();
}

async function toggleProgress(lessonId, completed) {
  const { error } = await db.from("lms_progress").upsert({
    student_id: state.user.id,
    lesson_id: lessonId,
    completed: !completed,
    completed_at: !completed ? new Date().toISOString() : null
  }, { onConflict: "student_id,lesson_id" });
  if (error) return showError(error.message);
  await loadWorkspace();
}

function openLesson(courseId, lessonId) {
  const course = courseById(courseId);
  const lesson = course?.lms_lessons?.find((item) => item.id === lessonId);
  if (!lesson) return;
  const completed = state.progress.some((item) => item.lesson_id === lessonId && item.completed);
  openModal(lesson.title, `<div class="row between"><span class="badge">${esc(course.title)}</span><span class="muted" style="font-size:11px">Lesson ${lesson.position} · ${lesson.duration_minutes || 0} min</span></div><div class="article-content">${esc(lesson.content || "No lesson content has been added yet.")}</div><div class="modal-actions"><button class="btn secondary" data-action="toggle-bookmark" data-type="lesson" data-id="${lesson.id}">${icon("bookmarks", 15)} ${isBookmarked("lesson", lesson.id) ? "Saved" : "Save lesson"}</button><button class="btn" data-action="complete-lesson" data-course="${course.id}" data-id="${lesson.id}" data-completed="${completed}">${icon("check", 15)} ${completed ? "Mark incomplete" : "Mark complete"}</button></div>`, true);
}

function viewSubjectMaterials(subjectId) {
  const subject = subjectById(subjectId);
  if (!subject) return;
  state.materialCourse = subject.course_id;
  state.materialSearch = subject.title;
  state.view = "materials";
  state.sidebarOpen = false;
  renderShell();
}

function openEvent(kind, id) {
  if (kind === "deadline") return openSubmissionForm(id);
  const event = state.events.find((item) => item.id === id);
  if (!event) return;
  openModal(event.title, `<div class="notice">${icon("calendar", 17)}<span>${formatDateTime(event.starts_at)}${event.ends_at ? ` – ${formatDateTime(event.ends_at)}` : ""}</span></div><p style="white-space:pre-wrap;line-height:1.7">${esc(event.description || "No additional details.")}</p>${event.course_id ? `<p class="muted" style="margin-top:16px">${esc(courseById(event.course_id)?.title || "")}</p>` : ""}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">Close</button></div>`);
}

async function signOut() {
  const { error } = await db.auth.signOut();
  if (error) return showError(error.message);
  clearWorkspaceState();
  readRecentSearches();
  renderAuth();
}

async function handleAction(event) {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "modal-backdrop" && event.target !== target) return;
  if (action === "search-backdrop" && event.target !== target) return;
  switch (action) {
    case "open-auth": state.authMode = "signin"; openAuthModal(); break;
    case "open-guide": window.open("how-to.html", "_blank", "noopener"); break;
    case "toggle-auth": state.authMode = state.authMode === "signin" ? "signup" : "signin"; openAuthModal(); requestAnimationFrame(() => $("#authEmail")?.focus()); break;
    case "nav": state.view = target.dataset.view; state.selectedCourse = null; state.sidebarOpen = false; if (state.view === "courses") state.courseSearch = ""; renderShell(); window.scrollTo({ top: 0, behavior: "smooth" }); break;
    case "toggle-sidebar": state.sidebarOpen = !state.sidebarOpen; renderShell(); break;
    case "close-sidebar": state.sidebarOpen = false; renderShell(); break;
    case "signout": await signOut(); break;
    case "open-search": openSearch(); break;
    case "close-search": closeSearch(); break;
    case "search-type": state.searchType = target.dataset.type; state.searchIndex = 0; openSearch(); requestAnimationFrame(() => { renderSearchResults(); $$(".search-dialog .tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.type === state.searchType)); }); break;
    case "recent-search": state.searchQuery = target.dataset.query; rememberSearch(state.searchQuery); openSearch(); requestAnimationFrame(() => { $("#globalSearchInput").value = state.searchQuery; renderSearchResults(); }); break;
    case "search-result": {
      const item = state.searchResults[Number(target.dataset.index)];
      if (!item) return;
      rememberSearch(state.searchQuery);
      closeSearch();
      if (item.action === "open-course") { state.selectedCourse = item.id; state.view = "course"; renderShell(); }
      else if (item.action === "open-lesson") { state.selectedCourse = item.courseId; openLesson(item.courseId, item.id); }
      else if (item.action === "view-subject-materials") viewSubjectMaterials(item.id);
      else if (item.action === "preview-material") await previewMaterial(item.id);
      else if (item.action === "review-activity") { state.view = "activities"; renderShell(); openReviewActivity(item.id); }
      else if (item.action === "submit-activity") { state.view = "activities"; renderShell(); openSubmissionForm(item.id); }
      break;
    }
    case "close-modal": closeModal(); break;
    case "course-tab": state.courseTab = target.dataset.tab; renderView(); break;
    case "open-course": state.selectedCourse = target.dataset.id; state.view = "course"; renderShell(); window.scrollTo({ top: 0, behavior: "smooth" }); break;
    case "create-course": openCourseForm(); break;
    case "edit-course": openCourseForm(target.dataset.id); break;
    case "create-subject": openSubjectForm(target.dataset.course || ""); break;
    case "create-lesson": openLessonForm(target.dataset.course); break;
    case "open-lesson": openLesson(target.dataset.course, target.dataset.id); break;
    case "complete-lesson": await toggleProgress(target.dataset.id, target.dataset.completed === "true"); openLesson(target.dataset.course, target.dataset.id); break;
    case "toggle-bookmark": await toggleBookmark(target.dataset.type, target.dataset.id); break;
    case "view-subject-materials": viewSubjectMaterials(target.dataset.id); break;
    case "create-material": openMaterialForm(); break;
    case "preview-material": await previewMaterial(target.dataset.id); break;
    case "download-material": await downloadMaterial(target.dataset.id); break;
    case "delete-material": await deleteMaterial(target.dataset.id); break;
    case "activity-filter": state.activityFilter = target.dataset.filter; renderView(); break;
    case "submit-activity": openSubmissionForm(target.dataset.id); break;
    case "view-submission": openSubmissionForm(target.dataset.id); break;
    case "review-activity": openReviewActivity(target.dataset.id); break;
    case "grade-submission": openGradeForm(target.dataset.id); break;
    case "create-activity": openActivityForm(); break;
    case "create-announcement": openAnnouncementForm(); break;
    case "create-event": openEventForm(); break;
    case "calendar-prev": state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() - 1, 1); renderView(); break;
    case "calendar-next": state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() + 1, 1); renderView(); break;
    case "calendar-today": state.calendarDate = new Date(); renderView(); break;
    case "open-event": openEvent(target.dataset.kind, target.dataset.id); break;
    case "mark-read": await db.from("lms_notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("id", target.dataset.id).eq("user_id", state.user.id); await refreshWorkspace(); break;
    case "mark-all-read": await db.from("lms_notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("user_id", state.user.id).is("read_at", null); await refreshWorkspace(); toast("All notifications marked as read"); break;
    case "profile-section": $$(".profile-menu button").forEach((button) => button.classList.toggle("active", button === target)); if (target.dataset.section === "academic") $("#profileProgram")?.focus(); if (target.dataset.section === "security") toast("Password and email changes are managed through Supabase Auth."); break;
    case "set-role": await setUserRole(target.dataset.id, target.dataset.role); break;
    case "copy-diagnostics": await copyDiagnostics(); break;
  }
}

async function handleSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const handlers = { auth: handleAuth, course: handleCourse, "join-course": joinCourse, subject: handleSubject, lesson: handleLesson, material: handleMaterial, activity: handleActivity, submission: handleSubmission, grade: handleGrade, announcement: handleAnnouncement, event: handleEvent, profile: handleProfile };
  await handlers[form.dataset.form]?.(form);
}

function handleInput(event) {
  const target = event.target;
  if (target.id === "globalSearchInput") {
    state.searchQuery = target.value;
    state.searchIndex = 0;
    renderSearchResults();
    return;
  }
  if (target.dataset.input === "course-search") { state.courseSearch = target.value; renderView(); requestAnimationFrame(() => { const next = $('[data-input="course-search"]'); next?.focus(); next?.setSelectionRange(next.value.length, next.value.length); }); }
  if (target.dataset.input === "course-category") { state.courseCategory = target.value; renderView(); }
  if (target.dataset.input === "subject-search") { state.subjectSearch = target.value; renderView(); requestAnimationFrame(() => { const next = $("#subjectSearch"); next?.focus(); next?.setSelectionRange(next.value.length, next.value.length); }); }
  if (target.dataset.input === "subject-course") { state.subjectCourse = target.value; renderView(); }
  if (target.dataset.input === "material-search") { state.materialSearch = target.value; renderView(); requestAnimationFrame(() => { const next = $('[data-input="material-search"]'); next?.focus(); next?.setSelectionRange(next.value.length, next.value.length); }); }
  if (target.dataset.input === "material-course") { state.materialCourse = target.value; renderView(); }
  if (target.dataset.input === "material-type") { state.materialType = target.value; renderView(); }
  if (target.id === "materialCourseSelect") updateSubjectOptions(target.value);
}

function handleChange(event) {
  if (event.target.name === "course_id" && event.target.closest('form[data-form="activity"]')) {
    const select = event.target.closest("form").querySelector('[name="subject_id"]');
    select.innerHTML = `<option value="">No subject</option>${subjectOptions(event.target.value)}`;
  }
}

function handleKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if ($("#globalSearchInput")) closeSearch(); else openSearch();
    return;
  }
  if (event.key === "Escape") {
    if ($("#globalSearchInput")) closeSearch();
    else if ($(".modal")) closeModal();
    else if (state.sidebarOpen) { state.sidebarOpen = false; renderShell(); }
    return;
  }
  if ($("#globalSearchInput") && ["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) {
    if (event.key === "ArrowDown") { event.preventDefault(); state.searchIndex = Math.min(state.searchIndex + 1, state.searchResults.length - 1); renderSearchResults(); }
    if (event.key === "ArrowUp") { event.preventDefault(); state.searchIndex = Math.max(state.searchIndex - 1, 0); renderSearchResults(); }
    if (event.key === "Enter") { event.preventDefault(); const item = state.searchResults[state.searchIndex]; if (item) $(`[data-action="search-result"][data-index="${state.searchResults.indexOf(item)}"]`)?.click(); }
  }
}

async function init() {
  localStorage.removeItem("learnspace.recentSearches");
  readRecentSearches();
  document.addEventListener("click", handleAction);
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("input", handleInput);
  document.addEventListener("change", handleChange);
  document.addEventListener("keydown", handleKeydown);
  const { data } = await db.auth.getSession();
  if (data.session) {
    switchWorkspaceUser(data.session.user);
    await loadWorkspace();
  } else {
    clearWorkspaceState();
    renderAuth();
    if (window.location.hash === "#signin") openAuthModal();
  }
  db.auth.onAuthStateChange((_event, session) => {
    if (session && (!state.user || state.user.id !== session.user.id)) {
      switchWorkspaceUser(session.user);
      loadWorkspace();
    } else if (!session && state.user) {
      clearWorkspaceState();
      renderAuth();
    }
  });
}

init();
