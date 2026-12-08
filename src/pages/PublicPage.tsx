import { useWorkspace } from "../app/WorkspaceContext";
import { Icon } from "../components/Icon";

export function PublicPage() {
  const { openAuth } = useWorkspace();

  const capabilities = [
    {
      icon: "courses",
      title: "Student-managed subjects",
      description:
        "Add the exact subjects you are taking this semester without clutter or preset catalog lists.",
    },
    {
      icon: "book",
      title: "Lessons & progress tracking",
      description:
        "Add structured lessons per subject, record notes, mark completed topics, and resume where you left off.",
    },
    {
      icon: "materials",
      title: "Study materials library",
      description:
        "Upload PDFs, slides, reviewers, images, and reference links organized cleanly under each subject.",
    },
    {
      icon: "activities",
      title: "Assignments & academics",
      description:
        "Create academic tasks, labs, exams, and deadlines, log completed work, and track your progress.",
    },
    {
      icon: "calendar",
      title: "Academic calendar",
      description:
        "See upcoming assignment deadlines alongside personal study schedules and exam reminders.",
    },
    {
      icon: "search",
      title: "Full-document search",
      description:
        "Search across your subjects, lessons, modules, assignments, and text inside uploaded PDFs or docs.",
    },
  ];

  return (
    <div className="min-h-screen ambient-mesh-light text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 glass-surface border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/eduvance_75c14b66.jpg"
              alt="EduVance logo"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200"
            />
            <span>EduVance</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#overview"
              className="hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#features"
              className="hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#about"
              className="hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => openAuth("signin", true)}
              className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              Sign in
              <Icon name="arrow" size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section
          id="home"
          className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-24"
        >
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wide text-emerald-800 mb-3">
                Quezon City University · Student Learning Workspace
              </p>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.08] max-w-xl">
                Built purely for students to organize subjects and academics.
              </h1>
              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                EduVance gives every student a clean, self-directed learning
                workspace—set up your degree course and year level, add your
                subjects, track lessons, and manage assignments in one place.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openAuth("signup", true)}
                  className="px-5 py-3 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  Create student account
                  <Icon name="arrow" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => openAuth("signin", true)}
                  className="px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:border-slate-400 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Sign in to portal
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                <span>100% student-managed</span>
                <span aria-hidden="true">·</span>
                <span>Subjects &amp; assignments</span>
                <span aria-hidden="true">·</span>
                <span>Private cloud study library</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-slate-200 bg-emerald-950 shadow-lg">
                <img
                  src="/src/assets/images/hero_campus_study_1796520411057.jpg"
                  alt="University students studying in a bright modern learning commons"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                  <p className="text-xs font-medium text-lime-300">
                    EduVance Student Workspace
                  </p>
                  <p className="mt-1 text-lg font-semibold leading-snug max-w-md">
                    Clear subject organization, academic deadlines, and personal
                    reviewers without clutter.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 3-Column Summary Strip below Hero */}
          <div
            id="overview"
            className="mt-14 grid sm:grid-cols-3 gap-5"
          >
            <div className="card-3d rounded-2xl border border-slate-200/90 bg-white p-6">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center mb-4">
                <Icon name="profile" size={20} />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Personalized academic profile
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Enter your name, course, and year level once after login so your
                dashboard always shows your student details.
              </p>
            </div>
            <div className="card-3d rounded-2xl border border-slate-200/90 bg-white p-6">
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center mb-4">
                <Icon name="courses" size={20} />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Self-managed subjects
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Add and customize your semester subjects, lessons, modules, and
                reviewers directly on your own schedule.
              </p>
            </div>
            <div className="card-3d rounded-2xl border border-slate-200/90 bg-white p-6">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
                <Icon name="progress" size={20} />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Assignments &amp; score tracking
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Track due dates, check off completed lessons, log assignment
                work, and monitor academic scores in real time.
              </p>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section
          id="features"
          className="border-t border-slate-200/80 bg-white py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-emerald-800 mb-2">
                Platform Capabilities
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                Everything students need for structured study.
              </h2>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                Built around the real day-to-day workflows of subjects,
                assignments, reviewers, and semester schedules.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {capabilities.map((item) => (
                <article
                  key={item.title}
                  className="card-3d rounded-2xl border border-slate-200/90 bg-slate-50/50 p-6"
                >
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-800 flex items-center justify-center mb-4">
                    <Icon name={item.icon} size={19} />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Student Workflow Section */}
        <section
          id="workflow"
          className="border-t border-slate-200/80 py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-emerald-800 mb-2">
                Student Workflow
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                Simple three-step academic routine.
              </h2>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                No waiting on codes or external permissions—every tool is ready
                the moment you sign in.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <article className="card-3d rounded-2xl border border-slate-200 bg-white p-7">
                <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                  Step 01
                </p>
                <h3 className="mt-1.5 text-xl font-bold text-slate-900">
                  Set your student details
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Right after signing in, confirm your full name, degree course,
                  and year level to personalize your Student Dashboard.
                </p>
              </article>

              <article className="card-3d rounded-2xl border border-slate-200 bg-white p-7">
                <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                  Step 02
                </p>
                <h3 className="mt-1.5 text-xl font-bold text-slate-900">
                  Add your subjects
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Open My Subjects to add each subject you take, create topic
                  modules and lessons, and upload study materials or links.
                </p>
              </article>

              <article className="card-3d rounded-2xl border border-slate-200 bg-white p-7">
                <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                  Step 03
                </p>
                <h3 className="mt-1.5 text-xl font-bold text-slate-900">
                  Manage assignments &amp; grades
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Add upcoming assignments, labs, and projects, log your
                  completed work, and track deadlines and study progress.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* About & CTA */}
        <section
          id="about"
          className="border-t border-slate-200/80 bg-white py-16"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="ambient-hero rounded-2xl p-8 sm:p-12 text-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
              <div className="max-w-xl">
                <p className="text-xs font-semibold text-lime-300 mb-2">
                  Ready to start
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-white">
                  Open your EduVance student workspace today.
                </h2>
                <p className="mt-2.5 text-sm text-emerald-100/85 leading-relaxed">
                  Sign in to manage your subjects and academics or create a new
                  student account in seconds.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => openAuth("signin", true)}
                  className="px-5 py-3 rounded-xl bg-lime-300 text-emerald-950 text-sm font-bold hover:bg-lime-200 transition-colors whitespace-nowrap"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => openAuth("signup", true)}
                  className="px-5 py-3 rounded-xl border border-white/25 text-white text-sm font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Create student account
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="inline-flex items-center gap-2">
            <img
              src="/assets/aistudio/eduvance_75c14b66.jpg"
              alt="EduVance logo"
              className="w-5 h-5 rounded object-cover"
            />
            <span className="font-bold text-slate-900">EduVance</span>
            <span>·</span>
            <span>Quezon City University Student Learning Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="how-to.html" className="hover:text-slate-900">
              User Guide
            </a>
            <a
              href="mailto:learningmanagementqcu@gmail.com?subject=%5BEduVance%20Support%5D%20Problem%20Report"
              className="hover:text-slate-900"
            >
              Report Problem (Email)
            </a>
            <a href="sms:098684240450" className="hover:text-slate-900">
              SMS: 098684240450
            </a>
            <button
              type="button"
              onClick={() => openAuth("signin", true)}
              className="hover:text-slate-900 font-medium"
            >
              Sign in
            </button>
            <span>© {new Date().getFullYear()} EduVance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
