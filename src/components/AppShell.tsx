import type { ReactNode } from "react";
import { currentUserName, useWorkspace } from "../app/WorkspaceContext";
import { isAdmin, upcomingActivities } from "../domain/lms";
import { initials } from "../lib/format";
import { Icon } from "../components/Icon";
import { WorkspacePages } from "../pages/WorkspacePages";

const pageTitles: Record<string, string> = {
  home: "Home", dashboard: "Dashboard", courses: "My courses", course: "Course", subjects: "My subjects", materials: "Learning materials", activities: "Activities & assignments", calendar: "Calendar", announcements: "Announcements", progress: "Progress & grades", bookmarks: "Bookmarks", notifications: "Notifications", profile: "Profile & settings", admin: "Administration", help: "Help & support"
};

function NavButton({ view, label, icon, count = 0 }: { view: string; label: string; icon: string; count?: number }) {
  const { state, navigate } = useWorkspace();
  return <button className={`nav-item ${state.view === view ? "active" : ""}`} onClick={() => navigate(view as never)}><Icon name={icon} size={18} /><span>{label}</span>{count ? <span className="nav-count">{count > 99 ? "99+" : count}</span> : null}</button>;
}

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  return <><div className="nav-label">{label}</div><nav className="nav-list">{children}</nav></>;
}

export function AppShell() {
  const { state, update, navigate, openAuth, setSearchOpen, signOut } = useWorkspace();
  const unread = state.notifications.filter((item) => !item.read_at).length;
  const upcoming = upcomingActivities(state).filter((item) => state.profile?.role === "instructor" || state.profile?.role === "admin" || !state.submissions.some((submission) => submission.activity_id === item.id && submission.student_id === state.user?.id)).length;
  const name = currentUserName(state);
  return <div className="app-shell">
    <div className="mobile-overlay" onClick={() => update({ sidebarOpen: false })} hidden={!state.sidebarOpen}></div>
    <aside className={`sidebar ${state.sidebarOpen ? "open" : ""}`} aria-label="Main navigation">
      <button className="brand brand-button" onClick={() => navigate("home")}><span className="brand-mark">L</span><span><span className="brand-name">LearnSpace</span><span className="brand-caption">Learning workspace</span></span></button>
      <button className="sidebar-search" onClick={() => setSearchOpen(true)}><Icon name="search" size={17} /><span>Search anything</span><kbd>Ctrl K</kbd></button>
      <NavGroup label="Workspace"><NavButton view="home" label="Home" icon="home" /><NavButton view="dashboard" label="Dashboard" icon="dashboard" /><NavButton view="courses" label="My courses" icon="courses" count={state.enrollments.length} /><NavButton view="subjects" label="My subjects" icon="subjects" /><NavButton view="materials" label="Materials" icon="materials" /><NavButton view="activities" label="Activities" icon="activities" count={upcoming} /></NavGroup>
      <NavGroup label="Academic"><NavButton view="calendar" label="Calendar" icon="calendar" /><NavButton view="announcements" label="Announcements" icon="announcements" /><NavButton view="progress" label="Progress & grades" icon="progress" /></NavGroup>
      <NavGroup label="Personal"><NavButton view="bookmarks" label="Bookmarks" icon="bookmarks" count={state.bookmarks.length} /><NavButton view="notifications" label="Notifications" icon="notifications" count={unread} /></NavGroup>
      <NavGroup label="Account"><NavButton view="profile" label="Profile" icon="profile" />{isAdmin(state) && <NavButton view="admin" label="Administration" icon="shield" />}<button className="nav-item" onClick={() => window.open("how-to.html", "_blank", "noopener")}><Icon name="help" size={18} /><span>How to use</span></button><NavButton view="help" label="Help & support" icon="help" /></NavGroup>
      <div className="sidebar-footer"><div className="sidebar-user"><div className="avatar">{initials(name)}</div><div><strong>{name}</strong><span>{state.profile?.role || "student"}</span></div></div><button className="text-button" onClick={() => void signOut()}><Icon name="logout" size={15} /> Sign out</button></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-button" onClick={() => update({ sidebarOpen: !state.sidebarOpen })} aria-label="Open navigation"><Icon name="menu" size={19} /></button><div className="breadcrumb">LearnSpace <span style={{ margin: "0 6px", color: "#aab5ae" }}>/</span> <strong>{pageTitles[state.view] || "LearnSpace"}</strong></div></div><div className="topbar-right"><button className="topbar-search" onClick={() => setSearchOpen(true)}><Icon name="search" size={17} /><span>Search courses, lessons, materials…</span></button><button className="icon-button" onClick={() => navigate("notifications")} aria-label="Notifications"><Icon name="bell" size={18} />{unread ? <span className="notification-dot"></span> : null}</button><button className="avatar" onClick={() => navigate("profile")} aria-label="Open profile">{initials(name)}</button></div></header>
      <div className="content" id="content">{state.loading && !state.courses.length && !state.loadErrors.length ? <div className="loading"><div className="stack" style={{ justifyItems: "center", gap: 14 }}><div className="spinner"></div><span>Preparing your learning workspace…</span></div></div> : <WorkspacePages />}</div>
      <footer className="app-footer"><span><strong>LearnSpace</strong> · Developed by the QCU LMS project team</span><a href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b/issues" target="_blank" rel="noopener">Help & issue reporting <Icon name="arrow" size={12} /></a></footer>
    </main>
  </div>;
}
