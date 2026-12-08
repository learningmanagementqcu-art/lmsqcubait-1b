import type { ReactNode } from "react";
import { currentUserName, useWorkspace } from "../app/WorkspaceContext";
import { courseById, mySubjects, upcomingActivities } from "../domain/lms";
import type { View } from "../domain/types";
import { initials } from "../lib/format";
import { Icon } from "./Icon";
import { WorkspacePages } from "../pages/WorkspacePages";

const pageTitles: Record<View, string> = {
  dashboard: "Student Dashboard",
  subjects: "My Subjects",
  subject: "Subject Workspace",
  materials: "Study Materials",
  activities: "Assignments & Academics",
  calendar: "Academic Calendar",
  notes: "Study Notes",
  progress: "Progress & Grades",
  bookmarks: "Bookmarks",
  notifications: "Notifications",
  profile: "Profile & Security",
  help: "Help & Support",
};

function NavButton({
  view,
  label,
  icon,
  count = 0,
  activeViewOverride,
}: {
  view: View;
  label: string;
  icon: string;
  count?: number;
  activeViewOverride?: View[];
}) {
  const { state, navigate } = useWorkspace();
  const active =
    state.view === view || Boolean(activeViewOverride?.includes(state.view));
  return (
    <button
      type="button"
      onClick={() => navigate(view)}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
        active
          ? "bg-lime-300 text-emerald-950 font-semibold"
          : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
      }`}
    >
      <Icon name={icon} size={17} />
      <span className="truncate">{label}</span>
      {count > 0 && (
        <span
          className={`ml-auto px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
            active
              ? "bg-emerald-950/15 text-emerald-950"
              : "bg-white/10 text-emerald-100"
          }`}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

function NavGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-5 first:mt-2">
      <p className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-emerald-300/65 uppercase">
        {label}
      </p>
      <nav className="space-y-1">{children}</nav>
    </div>
  );
}

export function AppShell() {
  const { state, update, navigate, setSearchOpen, signOut } = useWorkspace();
  const unread = state.notifications.filter((item) => !item.read_at && !item.is_read).length;
  const activeSubject =
    state.view === "subject" && state.selectedCourse
      ? courseById(state, state.selectedCourse)
      : undefined;
  const subjectsCount = mySubjects(state).length;
  const upcoming = upcomingActivities(state).filter(
    (item) =>
      !state.submissions.some(
        (submission) =>
          submission.activity_id === item.id &&
          submission.student_id === state.user?.id,
      ),
  ).length;
  const name = currentUserName(state);
  const subtitleMeta = [state.profile?.program, state.profile?.year_level]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="min-h-screen flex bg-[#f6f8f6] text-slate-900">
      {/* Mobile Drawer Backdrop */}
      {state.sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/45 lg:hidden"
          onClick={() => update({ sidebarOpen: false })}
        />
      )}

      {/* Fixed Sidebar */}
      <aside
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-emerald-950 text-white flex flex-col px-4 py-5 overflow-y-auto transition-transform duration-200 lg:translate-x-0 ${
          state.sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-2 mb-5">
          <button
            type="button"
            onClick={() => navigate("dashboard")}
            className="flex items-center gap-2.5 text-left"
          >
            <img
              src="/assets/aistudio/eduvance_75c14b66.jpg"
              alt="EduVance logo"
              className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <div>
              <span className="block font-bold text-base tracking-tight text-white leading-none">
                EduVance
              </span>
              <span className="block text-[11px] text-emerald-200/75 mt-1">
                Student Workspace
              </span>
            </div>
          </button>
          <button
            type="button"
            className="lg:hidden w-8 h-8 rounded-lg text-emerald-100 hover:bg-white/10 flex items-center justify-center"
            onClick={() => update({ sidebarOpen: false })}
            aria-label="Close navigation"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-emerald-100/85 transition-colors mb-2"
        >
          <Icon name="search" size={15} />
          <span className="truncate">Search workspace</span>
          <kbd className="ml-auto px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono">
            Ctrl K
          </kbd>
        </button>

        <div className="flex-1">
          <NavGroup label="Learning">
            <NavButton view="dashboard" label="Dashboard" icon="dashboard" />
            <NavButton
              view="subjects"
              label="My Subjects"
              icon="courses"
              count={subjectsCount}
              activeViewOverride={["subject"]}
            />
            <NavButton view="materials" label="Materials" icon="materials" />
            <NavButton
              view="activities"
              label="Assignments"
              icon="activities"
              count={upcoming}
            />
          </NavGroup>

          <NavGroup label="Academics">
            <NavButton view="progress" label="Progress & Grades" icon="progress" />
            <NavButton view="calendar" label="Calendar" icon="calendar" />
            <NavButton view="notes" label="Study Notes" icon="announcements" />
          </NavGroup>

          <NavGroup label="Personal">
            <NavButton
              view="bookmarks"
              label="Bookmarks"
              icon="bookmarks"
              count={state.bookmarks.length}
            />
            <NavButton
              view="notifications"
              label="Notifications"
              icon="notifications"
              count={unread}
            />
            <NavButton view="profile" label="Profile & Security" icon="profile" />
            <NavButton view="help" label="Help & Support" icon="help" />
          </NavGroup>
        </div>

        <div className="mt-6 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-9 h-9 rounded-full bg-lime-300 text-emerald-950 font-bold text-xs flex items-center justify-center shrink-0">
              {initials(name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{name}</p>
              <p className="text-[11px] text-emerald-200/75 truncate">
                {subtitleMeta || "Student"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-3 w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Icon name="logout" size={14} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 glass-surface border-b border-slate-200/80 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => update({ sidebarOpen: !state.sidebarOpen })}
              aria-label="Open navigation"
              className="lg:hidden w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-700 flex items-center justify-center"
            >
              <Icon name="menu" size={18} />
            </button>
            <div className="text-xs sm:text-sm text-slate-500 truncate">
              <span>EduVance</span>
              <span className="mx-2 text-slate-300">/</span>
              {activeSubject ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate("subjects")}
                    className="hover:text-slate-900"
                  >
                    My Subjects
                  </button>
                  <span className="mx-2 text-slate-300">/</span>
                  <strong className="font-semibold text-slate-900">
                    {activeSubject.department
                      ? `${activeSubject.department} — ${activeSubject.title}`
                      : activeSubject.title}
                  </strong>
                </>
              ) : (
                <strong className="font-semibold text-slate-900">
                  {pageTitles[state.view] || "Workspace"}
                </strong>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 w-64 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-500 hover:border-slate-300 transition-colors"
            >
              <Icon name="search" size={15} />
              <span className="truncate">Search subjects, materials...</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("notifications")}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center transition-colors"
            >
              <Icon name="bell" size={17} />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate("profile")}
              aria-label="Open profile"
              className="w-10 h-10 rounded-full bg-emerald-900 text-lime-300 text-xs font-bold flex items-center justify-center hover:bg-emerald-800 transition-colors"
            >
              {initials(name)}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-7 sm:py-9">
          {state.loading && !state.profile && !state.loadErrors.length ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-sm text-slate-500">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-emerald-800 animate-spin" />
              <span>Preparing your EduVance workspace...</span>
            </div>
          ) : (
            <WorkspacePages />
          )}
        </main>

        <footer className="border-t border-slate-200/80 bg-white/60 px-4 sm:px-8 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>EduVance · Student Learning Management System</span>
          <div className="flex flex-wrap items-center gap-4">
            <a href="how-to.html?logged_in=1" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900">
              User Guide
            </a>
            <a href="mailto:learningmanagementqcu@gmail.com" className="hover:text-slate-900">
              Email Dev
            </a>
            <a href="sms:098684240450" className="hover:text-slate-900">
              SMS: 098684240450
            </a>
            <button
              type="button"
              onClick={() => navigate("help")}
              className="hover:text-slate-900 font-medium"
            >
              Report Problem / Support
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
