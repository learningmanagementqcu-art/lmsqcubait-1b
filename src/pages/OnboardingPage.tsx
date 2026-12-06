import { useState, type FormEvent } from "react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Icon } from "../components/Icon";

const COURSE_SUGGESTIONS = [
  "BS Information Technology",
  "BS Computer Science",
  "BS Information Systems",
  "BS Computer Engineering",
  "BS Accountancy",
  "BS Business Administration",
  "BS Entrepreneurship",
  "BS Industrial Engineering",
];

const YEAR_LEVELS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "5th Year",
];

const SEMESTERS = ["First Semester", "Second Semester", "Summer"];

export function OnboardingPage() {
  const { state, saveProfile, signOut } = useWorkspace();
  const profile = state.profile;
  const meta = (state.user?.user_metadata || {}) as Record<string, unknown>;

  const defaultName =
    profile?.full_name?.trim() ||
    (typeof meta.full_name === "string" ? meta.full_name.trim() : "") ||
    "";

  const [fullName, setFullName] = useState(defaultName);
  const [program, setProgram] = useState(
    profile?.program?.trim() ||
      (typeof meta.program === "string" ? meta.program.trim() : "") ||
      "",
  );
  const [yearLevel, setYearLevel] = useState(
    profile?.year_level?.trim() ||
      (typeof meta.year_level === "string" ? meta.year_level.trim() : "") ||
      "",
  );
  const [semester, setSemester] = useState(
    profile?.semester?.trim() ||
      (typeof meta.semester === "string" ? meta.semester.trim() : "") ||
      "First Semester",
  );
  const [university, setUniversity] = useState(
    profile?.university?.trim() ||
      (typeof meta.university === "string" ? meta.university.trim() : "") ||
      "Quezon City University",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!program.trim()) {
      setError("Please enter or select your degree course.");
      return;
    }
    if (!yearLevel.trim()) {
      setError("Please select your current year level.");
      return;
    }

    setBusy(true);
    const ok = await saveProfile({
      full_name: fullName.trim(),
      program: program.trim(),
      year_level: yearLevel.trim(),
      semester: semester.trim(),
      university: university.trim() || "Quezon City University",
    });
    setBusy(false);
    if (!ok) {
      setError("Could not save your student information. Please review your details or notification banner and try again.");
    }
  };

  return (
    <div className="min-h-screen ambient-mesh-light flex flex-col justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-3">
            <img
              src="/assets/aistudio/eduvance_75c14b66.jpg"
              alt="EduVance logo"
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shadow-xs"
            />
            <div>
              <span className="block font-bold text-lg text-emerald-950 leading-none">
                EduVance
              </span>
              <span className="block text-xs text-slate-500 mt-1">
                Student Profile Setup
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Icon name="logout" size={14} />
            Sign out
          </button>
        </div>

        <section className="rounded-3xl border border-slate-200/90 bg-white shadow-xl overflow-hidden">
          <div className="ambient-hero px-6 py-7 sm:px-8 text-white">
            <p className="text-xs font-semibold text-lime-300">
              Welcome to EduVance
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight">
              Tell us about your studies
            </h1>
            <p className="mt-2 text-sm text-emerald-100/85 leading-relaxed max-w-xl">
              Before opening your dashboard, confirm your name, course, and year
              level so your academic information displays automatically across your
              workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2.5"
              >
                <Icon name="close" size={17} className="text-red-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="onboardName"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Full name
              </label>
              <input
                id="onboardName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Juan Dela Cruz"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="onboardCourse"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Course / Degree program
              </label>
              <input
                id="onboardCourse"
                type="text"
                required
                value={program}
                onChange={(e) => setProgram(e.target.value)}
                placeholder="e.g. BS Information Technology"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {COURSE_SUGGESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setProgram(item)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      program === item
                        ? "border-emerald-800 bg-emerald-900 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-700 hover:bg-emerald-50"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Year level
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {YEAR_LEVELS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setYearLevel(yr)}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                      yearLevel === yr
                        ? "border-emerald-900 bg-emerald-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-emerald-700 hover:bg-emerald-50"
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="onboardSemester"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Current semester
                </label>
                <select
                  id="onboardSemester"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      {sem}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="onboardUniversity"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  University / School
                </label>
                <input
                  id="onboardUniversity"
                  type="text"
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  placeholder="Quezon City University"
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                You can update these details anytime inside Profile &amp; Security.
              </p>
              <button
                type="submit"
                disabled={busy}
                className="h-11 px-6 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {busy ? "Saving..." : "Continue to Dashboard"}
                <Icon name="arrow" size={16} />
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
