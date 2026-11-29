import { Icon } from "../components/Icon";
import { useWorkspace } from "../app/WorkspaceContext";

const features = [
  ["courses", "", "Courses and subjects", "Follow official course content by subject, module, lesson, year level, and semester."],
  ["materials", "blue", "Learning materials", "Upload private files, keep personal resources, preview documents, and open external references."],
  ["activities", "amber", "Activities and assignments", "See instructions and deadlines, submit responses, and review grades and instructor feedback."],
  ["search", "blue", "Powerful global search", "Find courses, lessons, subjects, activities, and indexed text inside supported documents."],
  ["calendar", "", "Calendar and notifications", "Plan personal reminders, course events, exams, and deadlines with automatic updates."],
  ["progress", "amber", "Progress and bookmarks", "Track lesson completion, monitor grades, and save important content for quick access."]
] as const;

export function PublicPage() {
  const { openAuth } = useWorkspace();
  return <div className="public-page">
    <header className="public-header">
      <a className="brand" href="#home"><span className="brand-mark">L</span><span><span className="brand-name">LearnSpace</span><span className="brand-caption">Learning workspace</span></span></a>
      <nav className="public-nav" aria-label="Public navigation"><a href="#what-is-lms">What is LMS</a><a href="#features">Features</a><a href="how-to.html">How to use</a><a href="#roles">For roles</a><a href="#about">About</a></nav>
      <button className="btn small" type="button" onClick={() => openAuth("signin")}>Sign in <Icon name="arrow" size={14} /></button>
    </header>
    <main>
      <section className="public-hero" id="home">
        <div className="public-hero-copy">
          <div className="eyebrow">One place for your academic life</div>
          <h1>Learn with focus.<br />Move with purpose.</h1>
          <p>LearnSpace is a Learning Management System (LMS): a secure online platform that organizes lessons, course materials, activities, deadlines, communication, and academic progress in one place.</p>
          <div className="hero-actions"><a className="btn" href="#what-is-lms">See how it helps <Icon name="arrow" size={16} /></a><button className="btn secondary" type="button" onClick={() => openAuth("signin")}>Student sign in</button></div>
          <div className="public-trust"><span><Icon name="shield" size={16} /> Secure Supabase Auth</span><span><Icon name="search" size={16} /> Search lessons and documents</span><span><Icon name="spark" size={16} /> Personal and official content</span></div>
        </div>
        <aside className="public-intro-card">
          <span className="badge">Learning Management System</span>
          <h2>One workspace.<br />Less missed work.</h2>
          <p>Know what to study, where to find it, and what needs to be done next.</p>
          <ul><li><Icon name="check" size={16} /> Official lessons and subjects in one course space</li><li><Icon name="check" size={16} /> Personal materials kept separate from course content</li><li><Icon name="check" size={16} /> Deadlines, announcements, and progress at a glance</li><li><Icon name="check" size={16} /> Search across lessons and supported documents</li></ul>
          <a className="text-button" href="how-to.html">Read the complete user guide <Icon name="arrow" size={14} /></a>
          <button className="text-button" type="button" onClick={() => openAuth("signin")}>Already have an account? Sign in <Icon name="arrow" size={14} /></button>
        </aside>
      </section>
      <section className="public-proof" aria-label="Platform benefits">
        <div><span className="list-icon"><Icon name="courses" size={20} /></span><span><strong>Academically organized</strong><small>University, program, year, semester, subjects, and lessons.</small></span></div>
        <div><span className="list-icon blue"><Icon name="shield" size={20} /></span><span><strong>Private by default</strong><small>Role-based access and protected file storage.</small></span></div>
        <div><span className="list-icon amber"><Icon name="progress" size={20} /></span><span><strong>Progress you can see</strong><small>Completion, submissions, grades, and upcoming deadlines.</small></span></div>
      </section>
      <section className="public-section public-lms-definition" id="what-is-lms">
        <div className="public-section-head"><div><div className="eyebrow">What is an LMS?</div><h2>A learning system that keeps you on track.</h2></div><p>A Learning Management System is a web-based platform where students and instructors access course content, complete learning activities, communicate, and monitor academic progress.</p></div>
        <div className="student-help-grid">
          <article><span className="list-icon"><Icon name="book" size={20} /></span><h3>Find lessons faster</h3><p>Open subjects, modules, and lessons without searching through scattered files or chat messages.</p></article>
          <article><span className="list-icon blue"><Icon name="calendar" size={20} /></span><h3>Never miss deadlines</h3><p>See activities, exams, reminders, and announcements in one organized academic calendar.</p></article>
          <article><span className="list-icon amber"><Icon name="upload" size={20} /></span><h3>Keep materials safe</h3><p>Access official course resources and store your own files securely in a personal material library.</p></article>
          <article><span className="list-icon"><Icon name="progress" size={20} /></span><h3>Understand your progress</h3><p>Track completed lessons, submitted work, grades, and feedback so you know what to improve next.</p></article>
        </div>
      </section>
      <section className="public-section" id="features">
        <div className="public-section-head"><div><div className="eyebrow">Everything you need</div><h2>A complete learning workspace.</h2></div><p>Designed to reduce the clutter of scattered files, group chats, and separate portals.</p></div>
        <div className="public-feature-grid">{features.map(([icon, color, title, text]) => <article className="public-feature" key={title}><span className={`list-icon ${color}`}><Icon name={icon} size={21} /></span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>
      <section className="public-section public-roles" id="roles">
        <div className="public-section-head"><div><div className="eyebrow">Student-first workspace</div><h2>Learn first. Trusted users manage courses.</h2></div><p>LearnSpace is designed for students. Instructor and administrator tools appear only for authorized accounts and keep official course content organized.</p></div>
        <div className="public-role-grid">
          <article><span className="badge">Students</span><h3>Focus on learning</h3><p>Join private courses with your instructor's code, complete lessons, upload personal materials, submit activities, and track progress.</p></article>
          <article><span className="badge blue">Instructors</span><h3>Teach with structure</h3><p>Create courses, subjects, lessons, materials, announcements, activities, and course calendar events.</p></article>
          <article><span className="badge amber">Administrators</span><h3>Manage the platform</h3><p>Assign trusted roles, oversee users, and maintain secure access across the academic workspace.</p></article>
        </div>
      </section>
      <section className="public-section public-about" id="about">
        <div className="public-about-copy"><div className="eyebrow">About LearnSpace</div><h2>Made for the QCU learning community.</h2><p>LearnSpace is an academic learning management system designed to organize university learning in one accessible, responsive, and secure platform. It connects the existing LMS with modern course, content, communication, and progress workflows.</p><p>The project preserves existing course and enrollment data while expanding the system through safe, version-controlled Supabase migrations.</p></div>
        <aside className="public-developer"><span className="brand-mark"><Icon name="users" size={22} /></span><div><div className="eyebrow">Project team</div><h3>Developed by the QCU LMS project team</h3><p>Frontend experience, Supabase integration, database security, storage, and academic workflows.</p><a className="text-button" href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b" target="_blank" rel="noopener">View project repository <Icon name="arrow" size={14} /></a></div></aside>
      </section>
      <section className="public-cta"><div><div className="eyebrow">Your workspace is ready</div><h2>Bring your courses and learning materials together.</h2></div><button className="btn" type="button" onClick={() => openAuth("signin")} style={{ background: "var(--lime)", color: "var(--forest)" }}>Sign in to LearnSpace <Icon name="arrow" size={16} /></button></section>
    </main>
    <footer className="public-footer"><div><a className="brand" href="#home"><span className="brand-mark">L</span><span><span className="brand-name">LearnSpace</span><span className="brand-caption">Learning workspace</span></span></a><p>One secure place for courses, content, communication, and academic progress.</p></div><nav aria-label="Footer navigation"><a href="#what-is-lms">What is LMS</a><a href="#features">Features</a><a href="how-to.html">How to use</a><a href="#roles">For roles</a><a href="#about">About</a><button className="footer-signin" type="button" onClick={() => openAuth("signin")}>Sign in</button><a href="https://github.com/learningmanagementqcu-art/lmsqcubait-1b/issues" target="_blank" rel="noopener">Report an issue</a></nav><small>© {new Date().getFullYear()} LearnSpace · Quezon City University learning community</small></footer>
  </div>;
}
