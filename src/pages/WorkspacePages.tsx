import { useEffect, useMemo, useState, type FormEvent } from "react";
import { currentUserName, useWorkspace } from "../app/WorkspaceContext";
import {
  activityById,
  buildLearningTimeline,
  buildRecommendationInput,
  canAccessSubject,
  canManageSubject,
  completedLessonCount,
  courseById,
  filteredMySubjects,
  formatSubjectLabel,
  isBookmarked,
  lessonCount,
  mySubjects,
  overdueActivities,
  pendingActivities,
  subjectById,
  subjectProgress,
  submissionFor,
} from "../domain/lms";
import type { Activity, BookmarkType, Course, Material } from "../domain/types";
import {
  buildStudyRecommendations,
  type StudyRecommendation,
} from "../server/security";
import { fetchRecommendationsViaBackend } from "../services/api";
import {
  courseCoverTone,
  evaluatePasswordStrength,
  formatDate,
  formatDateTime,
  initials,
  relativeDate,
} from "../lib/format";
import { Icon } from "../components/Icon";
import {
  EmptyState,
  PageHead,
  ProgressBar,
  SectionHead,
  StatCard,
} from "../components/UI";

function SchemaNotice() {
  const { state } = useWorkspace();
  if (!state.loadErrors.length) return null;
  return (
    <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2.5">
      <Icon name="shield" size={16} className="text-amber-700" />
      <span>Some workspace data could not be loaded: {state.loadErrors[0].message}</span>
    </div>
  );
}

function BookmarkButton({
  type,
  id,
  label = false,
}: {
  type: BookmarkType;
  id: string;
  label?: boolean;
}) {
  const { state, toggleBookmark } = useWorkspace();
  const active = isBookmarked(state, type, id);
  return (
    <button
      type="button"
      onClick={() => void toggleBookmark(type, id)}
      aria-label={label ? undefined : `Bookmark ${type}`}
      className={
        label
          ? `px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              active
                ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`
          : `w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              active
                ? "bg-lime-300 text-emerald-950"
                : "bg-white/15 text-white hover:bg-white/25"
            }`
      }
    >
      <Icon name="bookmarks" size={14} />
      {label ? (active ? "Saved" : "Bookmark") : null}
    </button>
  );
}

const COVER_TONES: Record<string, string> = {
  emerald: "from-emerald-950 to-emerald-800",
  sapphire: "from-slate-900 to-sky-900",
  amber: "from-stone-900 to-amber-900",
  slate: "from-slate-900 to-slate-700",
  teal: "from-teal-950 to-emerald-900",
};

function SubjectCard({ subject }: { subject: Course }) {
  const { state, update, openModal } = useWorkspace();
  const lessons = lessonCount(state, subject.id);
  const tone = COVER_TONES[courseCoverTone(subject.id)] || COVER_TONES.emerald;
  const isOwner = canManageSubject(state, subject.id);

  return (
    <article className="card-3d rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col">
      <div
        className={`relative bg-gradient-to-br ${tone} p-5 text-white min-h-[124px] flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {subject.department && (
              <span className="px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-bold text-lime-200 tracking-wide">
                {subject.department}
              </span>
            )}
            <span className="text-[11px] font-medium text-emerald-100/85 truncate">
              {subject.category || "Subject"}
            </span>
          </div>
          <BookmarkButton type="course" id={subject.id} />
        </div>
        <h3 className="text-base font-bold text-white leading-snug line-clamp-2 mt-3">
          {subject.title}
        </h3>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
            <span>{subject.category || "Subject"}</span>
            <span aria-hidden="true">·</span>
            <span>
              {lessons} lesson{lessons === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600 line-clamp-2 leading-relaxed">
            {subject.description ||
              "Manage lessons, study materials, and assignments for this subject."}
          </p>
        </div>

        <div className="space-y-4">
          <ProgressBar state={state} courseId={subject.id} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                update({ selectedCourse: subject.id, view: "subject" })
              }
              className="flex-1 py-2 px-3 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              Open subject
              <Icon name="arrow" size={13} />
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() =>
                  openModal({ type: "subject-record", id: subject.id })
                }
                className="py-2 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Edit
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function MaterialRow({ material }: { material: Material }) {
  const {
    state,
    previewMaterial,
    downloadMaterial,
    deleteMaterial,
    toggleBookmark,
    openModal,
  } = useWorkspace();
  const subject = courseById(state, material.course_id);
  const topic = subjectById(state, material.subject_id);
  const icon = material.external_url
    ? "link"
    : material.material_type === "image"
      ? "image"
      : "file";
  const canDelete = material.uploaded_by === state.user?.id;

  return (
    <div className="py-3.5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
          <Icon name={icon} size={17} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-semibold text-slate-900 truncate">
              {material.title}
            </strong>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-[11px] font-semibold text-emerald-900 truncate max-w-[220px]">
              {formatSubjectLabel(subject)}
            </span>
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {[
              topic?.title,
              material.material_type,
              `v${material.version || 1}`,
              formatDate(material.created_at, { month: "short", day: "numeric" }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void toggleBookmark("material", material.id)}
          aria-label="Bookmark material"
          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
            isBookmarked(state, "material", material.id)
              ? "border-emerald-700 bg-emerald-50 text-emerald-900"
              : "border-slate-200 bg-white text-slate-500 hover:text-slate-900"
          }`}
        >
          <Icon name="bookmarks" size={14} />
        </button>
        <button
          type="button"
          onClick={() => void previewMaterial(material.id)}
          aria-label="Preview material"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center"
        >
          <Icon name="eye" size={14} />
        </button>
        <button
          type="button"
          onClick={() => void downloadMaterial(material.id)}
          aria-label="Download material"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center"
        >
          <Icon name="download" size={14} />
        </button>
        <button
          type="button"
          onClick={() =>
            openModal({
              type: "content-report",
              courseId: material.course_id,
              materialId: material.id,
              targetTitle: material.title,
            })
          }
          aria-label="Report material issue"
          title="Report incorrect or outdated material"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-amber-700 flex items-center justify-center"
        >
          <Icon name="flag" size={14} />
        </button>
        {canDelete && (
          <>
            <button
              type="button"
              onClick={() => openModal({ type: "material", id: material.id })}
              aria-label="Edit material"
              title="Edit study material"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center"
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              onClick={() =>
                openModal({
                  type: "confirm",
                  title: "Delete material",
                  message: `Delete "${material.title}"?`,
                  confirmLabel: "Delete",
                  onConfirm: async () => {
                    await deleteMaterial(material.id);
                  },
                })
              }
              aria-label="Delete material"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 flex items-center justify-center"
            >
              <Icon name="trash" size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ActivityRow({ activity }: { activity: Activity }) {
  const { state, openModal, deleteActivity } = useWorkspace();
  const submission = submissionFor(state, activity.id);
  const isOwner = canManageSubject(state, activity.course_id);
  const overdue = new Date(activity.due_at) < new Date() && !submission;
  const status = submission
    ? submission.grade != null
      ? `Scored · ${submission.grade}/${activity.max_points || 100}`
      : "Completed"
    : overdue
      ? "Overdue"
      : "Pending";

  return (
    <div className="py-3.5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0">
        <strong className="block text-sm font-semibold text-slate-900 truncate">
          {activity.title}
        </strong>
        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
          <span className="font-semibold text-emerald-800">
            {formatSubjectLabel(courseById(state, activity.course_id))}
          </span>{" "}
          ·{" "}
          {activity.activity_type
            ? `${activity.activity_type[0].toUpperCase()}${activity.activity_type.slice(1)} · `
            : ""}
          {relativeDate(activity.due_at)} ·{" "}
          <span
            className={
              overdue
                ? "text-red-600 font-semibold"
                : submission?.grade != null
                  ? "text-emerald-700 font-semibold"
                  : "text-slate-700 font-medium"
            }
          >
            {status}
          </span>
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {isOwner && (
          <>
            <button
              type="button"
              onClick={() => openModal({ type: "activity", id: activity.id })}
              aria-label="Edit assignment"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center"
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              onClick={() =>
                openModal({
                  type: "confirm",
                  title: "Delete assignment",
                  message: `Remove "${activity.title}"?`,
                  confirmLabel: "Delete",
                  onConfirm: async () => {
                    await deleteActivity(activity.id);
                  },
                })
              }
              aria-label="Delete assignment"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 flex items-center justify-center"
            >
              <Icon name="trash" size={14} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => openModal({ type: "submission", activityId: activity.id })}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
            submission
              ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              : "bg-emerald-900 text-white hover:bg-emerald-800"
          }`}
        >
          {submission ? "Update log" : "Submit work"}
          <Icon name="arrow" size={13} />
        </button>
      </div>
    </div>
  );
}

/**
 * STUDENT DASHBOARD
 * Displays Student Name, Course, Year Level, Semester & University cleanly alongside
 * Subjects, Lessons, Assignments & Academics progress.
 */
function DashboardPage() {
  const { state, navigate, update, openModal, setSearchOpen, openLessonView, markRead } =
    useWorkspace();
  const subjects = mySubjects(state);
  const fullName = currentUserName(state);
  const firstName = fullName.split(" ")[0];
  const profile = state.profile;

  const totalLessons = subjects.reduce(
    (sum, s) => sum + lessonCount(state, s.id),
    0,
  );
  const completedLessons = subjects.reduce(
    (sum, s) => sum + completedLessonCount(state, s.id),
    0,
  );
  const overallProgress = totalLessons
    ? Math.round((completedLessons / totalLessons) * 100)
    : 0;

  const pendingAssignments = pendingActivities(state);
  const overdueCount = overdueActivities(state).length;
  const unreadNotifications = state.notifications.filter(
    (n) => !n.read_at && !n.is_read,
  );
  const recentNotes = state.announcements
    .filter((a) => canAccessSubject(state, a.course_id))
    .slice(0, 4);
  const timeline = buildLearningTimeline(state);

  const recentLessonsResolved = state.recentLessons
    .map((entry) => {
      const subject = courseById(state, entry.courseId);
      const lesson = subject?.lms_lessons?.find((l) => l.id === entry.lessonId);
      if (!subject || !lesson || !canAccessSubject(state, subject.id)) {
        return null;
      }
      return { subject, lesson, accessedAt: entry.accessedAt };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 4);

  const recommendationInput = useMemo(
    () => buildRecommendationInput(state),
    [state],
  );
  const [recommendations, setRecommendations] = useState<StudyRecommendation[]>(() =>
    buildStudyRecommendations(recommendationInput),
  );

  useEffect(() => {
    let active = true;
    const localRecs = buildStudyRecommendations(recommendationInput);
    setRecommendations(localRecs);
    void fetchRecommendationsViaBackend(recommendationInput).then((serverRecs) => {
      if (active && serverRecs.length) {
        setRecommendations(serverRecs);
      }
    });
    return () => {
      active = false;
    };
  }, [recommendationInput]);

  return (
    <div className="space-y-7">
      {/* Student Identity & Welcome Banner */}
      <section className="ambient-hero rounded-2xl p-6 sm:p-8 text-white space-y-6">
        <div className="grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-xs font-semibold text-lime-300">
              {profile?.university || "Quezon City University"} · Student Portal
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Welcome back, {firstName}.
            </h1>
            <p className="text-sm text-emerald-100/85 max-w-xl leading-relaxed">
              {subjects.length > 0
                ? `You are tracking ${subjects.length} subject${subjects.length === 1 ? "" : "s"} with ${pendingAssignments.length} pending assignment${pendingAssignments.length === 1 ? "" : "s"}${overdueCount ? ` (${overdueCount} overdue)` : ""}.`
                : "Your student workspace is ready. Create your subjects or enroll in preconfigured self-paced courses whenever you are ready."}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openModal({ type: "subject-record" })}
                className="px-4 py-2.5 rounded-xl bg-lime-300 text-emerald-950 text-xs font-bold hover:bg-lime-200 transition-colors inline-flex items-center gap-1.5"
              >
                <Icon name="plus" size={14} />
                Add subject
              </button>
              <button
                type="button"
                onClick={() => openModal({ type: "catalog" })}
                className="px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors inline-flex items-center gap-1.5"
              >
                <Icon name="courses" size={14} />
                Browse courses
              </button>
              <button
                type="button"
                onClick={() => navigate("subjects")}
                className="px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors inline-flex items-center gap-1.5"
              >
                My Subjects
                <Icon name="arrow" size={14} />
              </button>
              <button
                type="button"
                onClick={() => openModal({ type: "activity" })}
                className="px-4 py-2.5 rounded-xl border border-white/20 text-white text-xs font-semibold hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
              >
                <Icon name="activities" size={14} />
                Add assignment
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="px-3.5 py-2.5 rounded-xl border border-white/20 text-white text-xs font-semibold hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
              >
                <Icon name="search" size={14} />
                Search
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm p-5">
            <p className="text-xs font-medium text-emerald-100/80">
              Overall lesson progress
            </p>
            <p className="mt-1 text-3xl font-bold text-white tabular-nums">
              {overallProgress}%
            </p>
            <p className="mt-1 text-xs text-emerald-100/80 tabular-nums mb-3">
              {completedLessons} of {totalLessons} lessons completed
            </p>
            <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-lime-300 transition-all duration-300"
                style={{ width: `${overallProgress}%` }}
              />
            </div>
          </div>
        </div>

        {/* Displayed Student Academic Information Strip */}
        <div className="pt-5 border-t border-white/15 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-left">
          <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/75 font-semibold">
              Student Name
            </p>
            <p className="text-sm font-bold text-white truncate mt-0.5">
              {fullName}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/75 font-semibold">
              Course
            </p>
            <p className="text-sm font-bold text-white truncate mt-0.5">
              {profile?.program || "Not set"}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/75 font-semibold">
              Year Level
            </p>
            <p className="text-sm font-bold text-white truncate mt-0.5">
              {profile?.year_level || "Not set"}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-emerald-200/75 font-semibold">
                Semester
              </p>
              <p className="text-sm font-bold text-white truncate mt-0.5">
                {profile?.semester || "First Semester"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("profile")}
              aria-label="Edit student information"
              className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-lime-200 flex items-center justify-center shrink-0"
            >
              <Icon name="edit" size={14} />
            </button>
          </div>
        </div>
      </section>

      {/* 4 Summary Metrics */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="My Subjects"
          value={subjects.length}
          iconName="courses"
          note={
            subjects.length
              ? "Active semester subjects"
              : "No subjects added yet"
          }
        />
        <StatCard
          label="Pending Assignments"
          value={pendingAssignments.length}
          iconName="activities"
          note={
            overdueCount > 0
              ? `${overdueCount} overdue · ${relativeDate(pendingAssignments[0].due_at)}`
              : pendingAssignments[0]
                ? relativeDate(pendingAssignments[0].due_at)
                : "All caught up"
          }
        />
        <StatCard
          label="Study Materials"
          value={state.materials.length}
          iconName="materials"
          note="Files, slides & study links"
        />
        <StatCard
          label="Completed Lessons"
          value={completedLessons}
          iconName="checkCircle"
          note={`${totalLessons} total lessons across subjects`}
        />
      </section>

      {/* Main 2-Column Content */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Recently accessed lessons"
              subtitle="Pick up right where you left off."
              action={
                <button
                  type="button"
                  onClick={() => navigate("subjects")}
                  className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  My Subjects
                </button>
              }
            />
            {recentLessonsResolved.length ? (
              <div className="divide-y divide-slate-100">
                {recentLessonsResolved.map(({ subject, lesson, accessedAt }) => (
                  <div
                    key={lesson.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {lesson.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate tabular-nums">
                        {subject.title} · Lesson {lesson.position} · Viewed{" "}
                        {formatDate(accessedAt, {
                          month: "short",
                          day: "numeric",
                        })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openLessonView(subject.id, lesson.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Resume
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                iconName="book"
                title="No recent lessons yet"
                text={
                  subjects.length
                    ? "Open a lesson from My Subjects to track your recent study history here."
                    : "Add a subject and create lessons to start tracking your study history."
                }
                action={
                  <button
                    type="button"
                    onClick={() =>
                      subjects.length
                        ? navigate("subjects")
                        : openModal({ type: "subject-record" })
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
                  >
                    {subjects.length ? "Open My Subjects" : "+ Add Subject"}
                  </button>
                }
                compact
              />
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="p-6 pb-3">
              <SectionHead
                title="Pending & upcoming assignments"
                subtitle="Deadlines across your subjects."
                action={
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openModal({ type: "activity" })}
                      className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                    >
                      + Add
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("activities")}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      View all
                    </button>
                  </div>
                }
              />
            </div>
            {pendingAssignments.length ? (
              <div className="divide-y divide-slate-100">
                {pendingAssignments.slice(0, 5).map((act) => (
                  <ActivityRow activity={act} key={act.id} />
                ))}
              </div>
            ) : (
              <div className="px-6 pb-6">
                <EmptyState
                  iconName="activities"
                  title="No pending deadlines"
                  text="Add assignments, labs, or projects inside your subjects to track deadlines here."
                  compact
                />
              </div>
            )}
          </section>

          {subjects.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <SectionHead
                title="Subject progress summary"
                subtitle="Completion status across your subjects."
                action={
                  <button
                    type="button"
                    onClick={() => navigate("progress")}
                    className="text-xs font-semibold text-emerald-800"
                  >
                    Grades &amp; details
                  </button>
                }
              />
              <div className="space-y-4">
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() =>
                      update({ selectedCourse: subject.id, view: "subject" })
                    }
                    className="w-full text-left p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-emerald-50/40 hover:border-emerald-200 transition-colors space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <strong className="text-sm text-slate-900 truncate">
                        {formatSubjectLabel(subject)}
                      </strong>
                      <span className="text-xs font-bold text-emerald-800 tabular-nums shrink-0">
                        {subjectProgress(state, subject.id)}%
                      </span>
                    </div>
                    <ProgressBar state={state} courseId={subject.id} />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Recommendations, Notifications, Study Notes, Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Recommended next steps"
              subtitle="Read-only study guidance from verified records."
            />
            {recommendations.length ? (
              <div className="space-y-2.5">
                {recommendations.slice(0, 4).map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">{rec.title}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        {rec.reason}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                        rec.priority === "high"
                          ? "bg-amber-100 text-amber-900"
                          : rec.priority === "medium"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {rec.priority}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                iconName="award"
                title="All study milestones on track"
                text="Enroll in a course or add subjects to receive automated read-only study recommendations."
                compact
              />
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Notifications"
              subtitle="Reminders and workspace updates."
              action={
                <button
                  type="button"
                  onClick={() => navigate("notifications")}
                  className="text-xs font-semibold text-emerald-800"
                >
                  View all
                </button>
              }
            />
            {unreadNotifications.length ? (
              <div className="divide-y divide-slate-100">
                {unreadNotifications.slice(0, 4).map((item) => {
                  const notifSubject = item.course_id
                    ? courseById(state, item.course_id)
                    : undefined;
                  return (
                    <div
                      key={item.id}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        {notifSubject && (
                          <p className="text-[11px] font-semibold text-emerald-800 truncate">
                            {formatSubjectLabel(notifSubject)}
                          </p>
                        )}
                        <p className="text-xs font-bold text-slate-900">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                          {item.body || item.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void markRead(item.id)}
                        className="text-[11px] font-semibold text-emerald-800 hover:underline shrink-0"
                      >
                        Mark read
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                iconName="notifications"
                title="All caught up"
                text="You have no unread notifications."
                compact
              />
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Study notes"
              subtitle="Pinned notes across your subjects."
              action={
                <button
                  type="button"
                  onClick={() => navigate("notes")}
                  className="text-xs font-semibold text-emerald-800"
                >
                  View all
                </button>
              }
            />
            {recentNotes.length ? (
              <div className="divide-y divide-slate-100">
                {recentNotes.map((item) => (
                  <div key={item.id} className="py-3">
                    <p className="text-xs font-semibold text-emerald-800">
                      {item.courses?.title ||
                        courseById(state, item.course_id)?.title ||
                        "Subject"}{" "}
                      ·{" "}
                      {formatDate(item.created_at, {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                iconName="announcements"
                title="No study notes yet"
                text="Save key subject reminders, formulas, or exam coverages."
                compact
              />
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Recent learning activity"
              subtitle="Your latest actions across EduVance."
            />
            {timeline.length ? (
              <div className="divide-y divide-slate-100">
                {timeline.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatDate(item.timestamp, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                iconName="clock"
                title="No activity yet"
                text="Added subjects, completed lessons, and assignments will build your timeline."
                compact
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/**
 * MY SUBJECTS PAGE
 * Student-managed subjects workspace. No join codes or administrator dependency.
 */
function SubjectsPage() {
  const { state, update, openModal } = useWorkspace();
  const subjects = mySubjects(state);
  const categories = [
    ...new Set(subjects.map((subject) => subject.category || "General")),
  ].sort();
  const filtered = filteredMySubjects(state);

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="My Subjects"
        title="Manage your subjects"
        subtitle="Create subjects you are taking or enroll in preconfigured self-paced courses."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openModal({ type: "catalog" })}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Icon name="courses" size={14} /> Browse preconfigured courses
            </button>
            <button
              type="button"
              onClick={() => openModal({ type: "subject-record" })}
              className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
            >
              <Icon name="plus" size={14} /> Add subject
            </button>
          </div>
        }
      />

      {subjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Icon
              name="search"
              size={16}
              className="absolute left-3.5 top-3 text-slate-400"
            />
            <input
              value={state.subjectSearch}
              onChange={(e) => update({ subjectSearch: e.target.value })}
              placeholder="Search your subjects by name or subject code..."
              aria-label="Search subjects"
              className="w-full h-10 rounded-xl border border-slate-200 bg-white pl-10 pr-14 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            {state.subjectSearch && (
              <button
                type="button"
                onClick={() => update({ subjectSearch: "" })}
                className="absolute right-2.5 top-2 px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:bg-slate-100"
              >
                Clear
              </button>
            )}
          </div>
          <select
            value={state.subjectCategory}
            onChange={(e) => update({ subjectCategory: e.target.value })}
            aria-label="Filter by category"
            className="h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 focus:border-emerald-700 focus:outline-none"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option value={cat} key={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      )}

      {filtered.length ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((subject) => (
            <SubjectCard subject={subject} key={subject.id} />
          ))}
        </div>
      ) : (
        <EmptyState
          iconName="courses"
          title={
            subjects.length === 0
              ? "You don't have any subjects yet."
              : "No matching subjects"
          }
          text={
            subjects.length === 0
              ? "Click Add subject to create your semester subject and organize lessons, modules, materials, and assignments."
              : "Try clearing your search or category filter to view all your subjects."
          }
          action={
            subjects.length === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openModal({ type: "subject-record" })}
                  className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
                >
                  <Icon name="plus" size={14} /> Add your first subject
                </button>
                <button
                  type="button"
                  onClick={() => openModal({ type: "catalog" })}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <Icon name="courses" size={14} /> Browse preconfigured courses
                </button>
              </div>
            ) : undefined
          }
        />
      )}
    </div>
  );
}

function SubjectDetailPage() {
  const {
    state,
    navigate,
    openModal,
    openLessonView,
    toggleProgress,
    toggleBookmark,
    unenrollFromCourse,
    deleteSubjectRecord,
    deleteLesson,
    deleteTopic,
    deleteAnnouncement,
    viewTopicMaterials,
  } = useWorkspace();
  const subject = courseById(state, state.selectedCourse);

  if (!subject || !canAccessSubject(state, subject.id)) {
    return (
      <EmptyState
        iconName="courses"
        title="Subject unavailable"
        text="This subject is not in your My Subjects workspace."
        action={
          <button
            type="button"
            onClick={() => navigate("subjects")}
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
          >
            Back to My Subjects
          </button>
        }
      />
    );
  }

  const isOwner = canManageSubject(state, subject.id);
  const lessons = [...(subject.lms_lessons || [])].sort(
    (a, b) => a.position - b.position,
  );
  const topics = state.subjects.filter((s) => s.course_id === subject.id);
  const materials = state.materials.filter((m) => m.course_id === subject.id);
  const activities = state.activities.filter((a) => a.course_id === subject.id);
  const notes = state.announcements.filter((a) => a.course_id === subject.id);
  const done = new Set(
    state.progress.filter((p) => p.completed).map((p) => p.lesson_id),
  );

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("subjects")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <Icon name="back" size={14} />
          Back to My Subjects
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <BookmarkButton type="course" id={subject.id} label />
          <button
            type="button"
            onClick={() => openModal({ type: "material", courseId: subject.id })}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Icon name="upload" size={14} /> Upload material
          </button>
          {isOwner ? (
            <>
              <button
                type="button"
                onClick={() => openModal({ type: "lesson", courseId: subject.id })}
                className="px-3.5 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
              >
                <Icon name="plus" size={14} /> Add lesson
              </button>
              <button
                type="button"
                onClick={() => openModal({ type: "activity", courseId: subject.id })}
                className="px-3.5 py-2 rounded-xl border border-emerald-800 bg-emerald-50 text-emerald-950 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5"
              >
                <Icon name="plus" size={14} /> Add assignment
              </button>
              <button
                type="button"
                onClick={() => openModal({ type: "subject-record", id: subject.id })}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <Icon name="edit" size={14} /> Edit
              </button>
              <button
                type="button"
                onClick={() =>
                  openModal({
                    type: "confirm",
                    title: "Delete subject",
                    message: `Remove "${subject.title}" and all of its lessons and assignments?`,
                    confirmLabel: "Delete subject",
                    onConfirm: async () => {
                      await deleteSubjectRecord(subject.id);
                    },
                  })
                }
                aria-label="Delete subject"
                className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-red-600 flex items-center justify-center"
              >
                <Icon name="trash" size={14} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() =>
                openModal({
                  type: "confirm",
                  title: "Leave preconfigured course",
                  message: `Unenroll from "${subject.title}"? Your personal study notes and uploaded materials stay safe if you re-enroll later.`,
                  confirmLabel: "Leave course",
                  onConfirm: async () => {
                    await unenrollFromCourse(subject.id);
                  },
                })
              }
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-red-700 hover:border-red-200"
            >
              Leave course
            </button>
          )}
        </div>
      </div>

      <section className="ambient-hero rounded-2xl p-6 sm:p-8 text-white grid lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8">
          <p className="text-xs font-semibold text-lime-300">
            {[
              subject.department,
              subject.category,
              subject.level,
              subject.semester,
              subject.year_level,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
            {subject.title}
          </h1>
          <p className="mt-2 text-sm text-emerald-100/85 max-w-2xl leading-relaxed">
            {subject.description ||
              "Manage lessons, topic modules, study materials, and assignments for this subject."}
          </p>
        </div>
        <div className="lg:col-span-4 rounded-2xl border border-white/15 bg-white/10 p-5">
          <p className="text-xs text-emerald-100/80">Subject completion</p>
          <p className="mt-1 text-3xl font-bold text-white tabular-nums">
            {subjectProgress(state, subject.id)}%
          </p>
          <p className="text-xs text-emerald-100/80 mb-3 tabular-nums">
            {completedLessonCount(state, subject.id)} of {lessons.length} lessons
          </p>
          <ProgressBar state={state} courseId={subject.id} hero />
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6">
          <SectionHead
            title="Lessons & study topics"
            subtitle="Read lesson notes and check off each lesson as you study."
            action={
              isOwner ? (
                <button
                  type="button"
                  onClick={() => openModal({ type: "lesson", courseId: subject.id })}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  + Add lesson
                </button>
              ) : undefined
            }
          />
          {lessons.length ? (
            <div className="divide-y divide-slate-100">
              {lessons.map((lesson) => {
                const completed = done.has(lesson.id);
                return (
                  <div
                    key={lesson.id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => void toggleProgress(subject.id, lesson.id)}
                        aria-label={
                          completed ? "Mark incomplete" : "Mark complete"
                        }
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          completed
                            ? "bg-emerald-800 border-emerald-800 text-white"
                            : "border-slate-300 bg-white text-transparent hover:border-emerald-700"
                        }`}
                      >
                        <Icon name="check" size={14} />
                      </button>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate tabular-nums">
                          {lesson.position}. {lesson.title}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {lesson.duration_minutes || 0} min ·{" "}
                          {completed ? "Completed" : "Not completed"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "lesson",
                                courseId: subject.id,
                                lessonId: lesson.id,
                              })
                            }
                            aria-label="Edit lesson"
                            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center"
                          >
                            <Icon name="edit" size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "confirm",
                                title: "Delete lesson",
                                message: `Delete "${lesson.title}"?`,
                                confirmLabel: "Delete",
                                onConfirm: async () => {
                                  await deleteLesson(lesson.id);
                                },
                              })
                            }
                            aria-label="Delete lesson"
                            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 flex items-center justify-center"
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openLessonView(subject.id, lesson.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              iconName="book"
              title="No lessons yet"
              text="Add your first lesson or study topic inside this subject."
              action={
                isOwner ? (
                  <button
                    type="button"
                    onClick={() => openModal({ type: "lesson", courseId: subject.id })}
                    className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
                  >
                    + Add lesson
                  </button>
                ) : undefined
              }
              compact
            />
          )}
        </section>

        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="p-6 pb-2">
              <SectionHead
                title="Assignments & academics"
                subtitle={`${activities.length} total`}
                action={
                  isOwner ? (
                    <button
                      type="button"
                      onClick={() =>
                        openModal({ type: "activity", courseId: subject.id })
                      }
                      className="text-xs font-semibold text-emerald-800 hover:underline"
                    >
                      + Add assignment
                    </button>
                  ) : undefined
                }
              />
            </div>
            {activities.length ? (
              <div className="divide-y divide-slate-100">
                {activities.map((act) => (
                  <ActivityRow activity={act} key={act.id} />
                ))}
              </div>
            ) : (
              <div className="px-6 pb-6">
                <EmptyState
                  iconName="activities"
                  title="No assignments yet"
                  text="Track homework, labs, exams, and deadlines for this subject."
                  compact
                />
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Topic modules"
              action={
                <button
                  type="button"
                  onClick={() => openModal({ type: "topic", courseId: subject.id })}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  + Add module
                </button>
              }
            />
            {topics.length ? (
              <div className="space-y-2">
                {topics.map((topic) => (
                  <div
                    key={topic.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {topic.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {topic.code || "Module"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleBookmark("subject", topic.id)}
                        aria-label="Bookmark topic module"
                        className={
                          isBookmarked(state, "subject", topic.id)
                            ? "text-emerald-800"
                            : "text-slate-400 hover:text-slate-700"
                        }
                      >
                        <Icon name="bookmarks" size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => viewTopicMaterials(topic.id)}
                        className="text-[11px] font-semibold text-emerald-800 hover:underline"
                      >
                        Files
                      </button>
                      {topic.created_by === state.user?.id && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "topic",
                                id: topic.id,
                                courseId: subject.id,
                              })
                            }
                            aria-label="Edit module"
                            className="text-slate-400 hover:text-slate-800"
                          >
                            <Icon name="edit" size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "confirm",
                                title: "Delete topic module",
                                message: `Remove "${topic.title}"?`,
                                confirmLabel: "Delete",
                                onConfirm: async () => {
                                  await deleteTopic(topic.id);
                                },
                              })
                            }
                            aria-label="Delete module"
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No topic modules yet. Organize files by chapter or unit.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Subject notes"
              action={
                isOwner ? (
                  <button
                    type="button"
                    onClick={() =>
                      openModal({ type: "announcement", courseId: subject.id })
                    }
                    className="text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    + Add note
                  </button>
                ) : undefined
              }
            />
            {notes.length ? (
              <div className="space-y-3">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">
                        {note.title}
                      </p>
                      {note.created_by === state.user?.id && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "announcement",
                                id: note.id,
                                courseId: subject.id,
                              })
                            }
                            aria-label="Edit note"
                            className="text-slate-400 hover:text-slate-800"
                          >
                            <Icon name="edit" size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                type: "confirm",
                                title: "Delete note",
                                message: `Delete "${note.title}"?`,
                                confirmLabel: "Delete",
                                onConfirm: async () => {
                                  await deleteAnnouncement(note.id);
                                },
                              })
                            }
                            aria-label="Delete note"
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">
                      {note.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Save quick study reminders or exam notes for this subject.
              </p>
            )}
          </section>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="p-6 pb-2">
          <SectionHead
            title="Study materials"
            subtitle="PDFs, reviewers, slides, and links for this subject."
            action={
              <button
                type="button"
                onClick={() => openModal({ type: "material", courseId: subject.id })}
                className="text-xs font-semibold text-emerald-800 hover:underline"
              >
                + Upload material
              </button>
            }
          />
        </div>
        {materials.length ? (
          <div className="divide-y divide-slate-100">
            {materials.map((m) => (
              <MaterialRow material={m} key={m.id} />
            ))}
          </div>
        ) : (
          <div className="px-6 pb-6">
            <EmptyState
              iconName="materials"
              title="No materials yet"
              text="Upload a PDF, document, slides, or useful link for this subject."
              compact
            />
          </div>
        )}
      </section>
    </div>
  );
}

function MaterialsPage() {
  const { state, update, openModal } = useWorkspace();
  const subjects = mySubjects(state);
  const filtered = state.materials.filter((material) => {
    const subject = courseById(state, material.course_id);
    const topic = subjectById(state, material.subject_id);
    return (
      canAccessSubject(state, material.course_id) &&
      (state.materialCourse === "all" ||
        material.course_id === state.materialCourse) &&
      (state.materialType === "all" ||
        material.material_type === state.materialType) &&
      `${material.title} ${material.description || ""} ${material.content_text || ""} ${subject?.title || ""} ${topic?.title || ""}`
        .toLowerCase()
        .includes(state.materialSearch.toLowerCase())
    );
  });

  const types = [
    "pdf",
    "document",
    "presentation",
    "image",
    "text",
    "module",
    "activity",
    "reference",
    "link",
    "other",
  ];

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Study Materials"
        title="Subject study library"
        subtitle="Upload, preview, and organize PDFs, reviewers, documents, and reference links across your subjects."
        actions={
          <button
            type="button"
            onClick={() => openModal({ type: "material" })}
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
          >
            <Icon name="upload" size={14} /> Upload material
          </button>
        }
      />

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Icon
            name="search"
            size={16}
            className="absolute left-3.5 top-3 text-slate-400"
          />
          <input
            value={state.materialSearch}
            onChange={(e) => update({ materialSearch: e.target.value })}
            placeholder="Search material titles or document text..."
            aria-label="Search study materials"
            className="w-full h-10 rounded-xl border border-slate-200 bg-white pl-10 pr-14 text-sm focus:border-emerald-700 focus:outline-none"
          />
          {state.materialSearch && (
            <button
              type="button"
              onClick={() => update({ materialSearch: "" })}
              className="absolute right-2.5 top-2 px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Clear
            </button>
          )}
        </div>
        <select
          value={state.materialCourse}
          onChange={(e) => update({ materialCourse: e.target.value })}
          className="h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm"
        >
          <option value="all">All subjects</option>
          {subjects.map((s) => (
            <option value={s.id} key={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <select
          value={state.materialType}
          onChange={(e) => update({ materialType: e.target.value })}
          className="h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm"
        >
          <option value="all">All types</option>
          {types.map((t) => (
            <option value={t} key={t}>
              {t[0].toUpperCase() + t.slice(1)}
            </option>
          ))}
        </select>
        {(state.materialSearch ||
          state.materialCourse !== "all" ||
          state.materialType !== "all") && (
          <button
            type="button"
            onClick={() =>
              update({
                materialSearch: "",
                materialCourse: "all",
                materialType: "all",
              })
            }
            className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Reset filters
          </button>
        )}
      </div>

      {filtered.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {filtered.map((material) => (
            <MaterialRow material={material} key={material.id} />
          ))}
        </div>
      ) : (
        <EmptyState
          iconName="materials"
          title="No materials found"
          text="Upload your own PDF, Word document, slides, image, or study link under any of your subjects."
        />
      )}
    </div>
  );
}

function ActivitiesPage() {
  const { state, update, openModal } = useWorkspace();
  const overdueCount = overdueActivities(state).length;
  const hasScored = state.submissions.some((s) => s.grade != null);

  const filtered = state.activities
    .filter((activity) => {
      if (!canAccessSubject(state, activity.course_id)) return false;
      const submission = submissionFor(state, activity.id);
      if (state.activityFilter === "submitted") {
        return Boolean(submission && submission.grade == null);
      }
      if (state.activityFilter === "graded") {
        return Boolean(submission && submission.grade != null);
      }
      if (state.activityFilter === "overdue") {
        return new Date(activity.due_at) < new Date() && !submission;
      }
      if (state.activityFilter === "upcoming") {
        return new Date(activity.due_at) >= new Date() && !submission;
      }
      return true;
    })
    .sort(
      (a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime(),
    );

  const tabs: Array<readonly [typeof state.activityFilter, string]> = [
    ["upcoming", "Upcoming"],
    ["overdue", overdueCount ? `Overdue (${overdueCount})` : "Overdue"],
    ["submitted", "Completed"],
    ...(hasScored ? ([["graded", "Scored"]] as const) : []),
    ["all", "All"],
  ];

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Academics"
        title="Assignments & tasks"
        subtitle="Create and manage assignments, labs, exams, and projects across your subjects."
        actions={
          <button
            type="button"
            onClick={() => openModal({ type: "activity" })}
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
          >
            <Icon name="plus" size={14} /> Add assignment
          </button>
        }
      />

      <div className="inline-flex flex-wrap p-1 rounded-xl border border-slate-200 bg-white gap-1">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => update({ activityFilter: value })}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              state.activityFilter === value
                ? value === "overdue"
                  ? "bg-red-700 text-white"
                  : "bg-emerald-900 text-white"
                : value === "overdue" && overdueCount > 0
                  ? "text-red-700 hover:bg-red-50"
                  : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {filtered.map((activity) => (
            <ActivityRow activity={activity} key={activity.id} />
          ))}
        </div>
      ) : (
        <EmptyState
          iconName="activities"
          title="No assignments in this view"
          text="Click Add assignment to record a deadline, lab, or project for any of your subjects."
          action={
            <button
              type="button"
              onClick={() => openModal({ type: "activity" })}
              className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
            >
              + Add assignment
            </button>
          }
          compact
        />
      )}
    </div>
  );
}

type CalendarItem = {
  id: string;
  kind: "event" | "deadline";
  title: string;
  date: string;
  course_id?: string | null;
};

function CalendarPage() {
  const { state, update, openModal } = useWorkspace();
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const date = new Date(
    state.calendarDate.getFullYear(),
    state.calendarDate.getMonth(),
    1,
  );
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = (date.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();
  const today = new Date();
  const selectedKey = `${selectedDay.getFullYear()}-${selectedDay.getMonth()}-${selectedDay.getDate()}`;

  const events: CalendarItem[] = [
    ...state.events
      .filter(
        (event) =>
          !event.course_id || canAccessSubject(state, event.course_id),
      )
      .map((event) => ({
        ...event,
        kind: "event" as const,
        title: event.title,
        date: event.starts_at,
      })),
    ...state.activities
      .filter((activity) => canAccessSubject(state, activity.course_id))
      .map((activity) => ({
        ...activity,
        kind: "deadline" as const,
        title: activity.title,
        date: activity.due_at,
      })),
  ];

  const dayKeyFor = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  const selectedDayEvents = events
    .filter((ev) => dayKeyFor(new Date(ev.date)) === selectedKey)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const cells = Array.from({ length: 42 }, (_, i) => {
    const dayNumber = i - firstDay + 1;
    const outside = dayNumber < 1 || dayNumber > daysInMonth;
    const currentDay = outside
      ? dayNumber < 1
        ? daysInPrev + dayNumber
        : dayNumber - daysInMonth
      : dayNumber;
    const cellDate = new Date(
      year,
      month + (outside ? (dayNumber < 1 ? -1 : 1) : 0),
      currentDay,
    );
    const key = dayKeyFor(cellDate);
    const dayEvents = events.filter((event) => dayKeyFor(new Date(event.date)) === key);
    const isToday = cellDate.toDateString() === today.toDateString();
    const isSelected = key === selectedKey;

    return (
      <div
        key={key}
        role="button"
        tabIndex={0}
        onClick={() => setSelectedDay(cellDate)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedDay(cellDate);
          }
        }}
        className={`min-h-[82px] sm:min-h-[92px] border-r border-b border-slate-100 p-1.5 sm:p-2 text-left cursor-pointer transition-colors ${
          isSelected
            ? "bg-emerald-50/50 ring-2 ring-inset ring-emerald-700"
            : outside
              ? "bg-slate-50/70 text-slate-400 hover:bg-slate-100/70"
              : "bg-white hover:bg-slate-50/80"
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span
            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs tabular-nums ${
              isToday
                ? "bg-emerald-900 text-white font-bold"
                : isSelected
                  ? "bg-emerald-100 text-emerald-950 font-bold"
                  : "font-medium text-slate-700"
            }`}
          >
            {currentDay}
          </span>
          {dayEvents.length > 0 && (
            <span className="sm:hidden inline-flex items-center justify-center px-1.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold tabular-nums">
              {dayEvents.length}
            </span>
          )}
        </div>
        <div className="hidden sm:block mt-1 space-y-1">
          {dayEvents.slice(0, 2).map((ev) => {
            const evSubject = ev.course_id ? courseById(state, ev.course_id) : undefined;
            const prefix = evSubject ? evSubject.department || evSubject.title : "";
            const label = prefix ? `${prefix}: ${ev.title}` : ev.title;
            return (
              <button
                key={`${ev.kind}-${ev.id}`}
                type="button"
                title={evSubject ? `${formatSubjectLabel(evSubject)} — ${ev.title}` : ev.title}
                onClick={(e) => {
                  e.stopPropagation();
                  if (ev.kind === "deadline") {
                    openModal({ type: "submission", activityId: ev.id });
                  } else {
                    openModal({ type: "event-view", eventId: ev.id });
                  }
                }}
                className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate ${
                  ev.kind === "deadline"
                    ? "bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                }`}
              >
                {label}
              </button>
            );
          })}
          {dayEvents.length > 2 && (
            <p className="text-[10px] font-semibold text-emerald-800 px-1">
              +{dayEvents.length - 2} more
            </p>
          )}
        </div>
      </div>
    );
  });

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Schedule"
        title="Academic calendar"
        subtitle="Assignment due dates, exam schedules, and personal study reminders."
        actions={
          <button
            type="button"
            onClick={() => openModal({ type: "event" })}
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Icon name="plus" size={14} /> Add event
          </button>
        }
      />

      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-5 flex items-center justify-between border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {formatDate(date, { month: "long", year: "numeric" })}
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {events.length} scheduled item{events.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() =>
                update({ calendarDate: new Date(year, month - 1, 1) })
              }
              className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50"
            >
              <Icon name="back" size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                update({ calendarDate: now });
                setSelectedDay(now);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                update({ calendarDate: new Date(year, month + 1, 1) })
              }
              className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50"
            >
              <Icon name="arrow" size={15} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 text-center py-2 text-[11px] font-semibold text-slate-500">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7">{cells}</div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <SectionHead
          title={`Agenda for ${formatDate(selectedDay, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}`}
          subtitle="Click any day on the calendar to inspect all events and due dates."
          action={
            <button
              type="button"
              onClick={() => openModal({ type: "event" })}
              className="text-xs font-semibold text-emerald-800 hover:underline"
            >
              + Add event
            </button>
          }
        />
        {selectedDayEvents.length ? (
          <div className="divide-y divide-slate-100">
            {selectedDayEvents.map((ev) => (
              <div
                key={`${ev.kind}-${ev.id}`}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-800">
                    {ev.kind === "deadline" ? "Assignment deadline" : "Calendar event"}
                    {ev.course_id
                      ? ` · ${formatSubjectLabel(courseById(state, ev.course_id))}`
                      : " · Personal schedule"}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                    {ev.title}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatDateTime(ev.date)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    ev.kind === "deadline"
                      ? openModal({ type: "submission", activityId: ev.id })
                      : openModal({ type: "event-view", eventId: ev.id })
                  }
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {ev.kind === "deadline" ? "Log work" : "View / Edit"}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            iconName="calendar"
            title="Nothing scheduled on this day"
            text="Select another highlighted day or add a personal study event."
            compact
          />
        )}
      </section>
    </div>
  );
}

function NotesPage() {
  const { state, openModal, deleteAnnouncement } = useWorkspace();
  const notes = state.announcements.filter((item) =>
    canAccessSubject(state, item.course_id),
  );

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Study Notes"
        title="Subject notes & reminders"
        subtitle="Keep key takeaways, exam coverages, and class reminders grouped by subject."
        actions={
          <button
            type="button"
            onClick={() => openModal({ type: "announcement" })}
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
          >
            <Icon name="plus" size={14} /> Add study note
          </button>
        }
      />

      {notes.length ? (
        <div className="space-y-4">
          {notes.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-800">
                  {item.courses?.title ||
                    courseById(state, item.course_id)?.title ||
                    "Subject note"}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 tabular-nums">
                    {formatDateTime(item.created_at)}
                  </span>
                  {item.created_by === state.user?.id && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          openModal({
                            type: "announcement",
                            id: item.id,
                            courseId: item.course_id,
                          })
                        }
                        aria-label="Edit study note"
                        className="text-slate-400 hover:text-slate-800"
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openModal({
                            type: "confirm",
                            title: "Delete study note",
                            message: `Delete "${item.title}"?`,
                            confirmLabel: "Delete",
                            onConfirm: async () => {
                              await deleteAnnouncement(item.id);
                            },
                          })
                        }
                        aria-label="Delete study note"
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1">
                {item.title}
              </h3>
              <p className="mt-2.5 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                {item.content}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          iconName="announcements"
          title="No study notes yet"
          text="Create study notes to keep exam schedules, formulas, and class reminders organized."
          action={
            <button
              type="button"
              onClick={() => openModal({ type: "announcement" })}
              className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
            >
              + Add study note
            </button>
          }
        />
      )}
    </div>
  );
}

function ProgressPage() {
  const { state, navigate, update, openModal } = useWorkspace();
  const subjects = mySubjects(state);
  const mySubmissions = state.submissions.filter(
    (s) => s.student_id === state.user?.id,
  );

  return (
    <div className="space-y-7">
      <PageHead
        eyebrow="Academic Record"
        title="Progress & grades"
        subtitle="Lesson completion across your subjects and logged assignment work."
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <SectionHead
          title="Subject progress"
          subtitle="Track lesson completion per subject."
        />
        {subjects.length ? (
          <div className="grid sm:grid-cols-2 gap-4">
            {subjects.map((subject) => (
              <div
                key={subject.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900 truncate">
                    {subject.title}
                  </strong>
                  <button
                    type="button"
                    onClick={() =>
                      update({ selectedCourse: subject.id, view: "subject" })
                    }
                    className="text-xs font-semibold text-emerald-800 hover:underline shrink-0"
                  >
                    Open
                  </button>
                </div>
                <ProgressBar state={state} courseId={subject.id} />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            iconName="courses"
            title="You don't have any subjects yet."
            text="Add a subject in My Subjects to start tracking lesson progress."
            action={
              <button
                type="button"
                onClick={() => navigate("subjects")}
                className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
              >
                Go to My Subjects
              </button>
            }
            compact
          />
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <SectionHead
          title="Assignments & work logs"
          subtitle={`${mySubmissions.length} submitted work log${mySubmissions.length === 1 ? "" : "s"}`}
        />
        {mySubmissions.length ? (
          <div className="divide-y divide-slate-100">
            {mySubmissions.map((sub) => {
              const act = activityById(state, sub.activity_id);
              const subject = act ? courseById(state, act.course_id) : null;
              return (
                <div
                  key={sub.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {act?.title || "Assignment"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {subject?.title || "Subject"} · Logged{" "}
                      {formatDateTime(sub.submitted_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                      {sub.grade != null
                        ? `${sub.grade} / ${act?.max_points || 100}`
                        : "Submitted"}
                    </span>
                    {act && (
                      <button
                        type="button"
                        onClick={() =>
                          openModal({ type: "submission", activityId: act.id })
                        }
                        className="text-xs font-semibold text-emerald-800 hover:underline"
                      >
                        Update log
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            iconName="award"
            title="No completed assignments yet"
            text="Submit your assignment completion logs to view your academic summary here."
            compact
          />
        )}
      </section>
    </div>
  );
}

function BookmarksPage() {
  const {
    state,
    navigate,
    update,
    openLessonView,
    previewMaterial,
    toggleBookmark,
    viewTopicMaterials,
  } = useWorkspace();

  const items = state.bookmarks
    .map((bookmark) => {
      if (bookmark.course_id) {
        const subject = courseById(state, bookmark.course_id);
        return subject && canAccessSubject(state, subject.id)
          ? {
              type: "course" as const,
              id: subject.id,
              title: subject.title,
              subtitle: subject.category || "Subject",
              iconName: "courses",
            }
          : null;
      }
      if (bookmark.lesson_id) {
        for (const subject of state.courses) {
          if (!canAccessSubject(state, subject.id)) continue;
          const lesson = subject.lms_lessons?.find(
            (l) => l.id === bookmark.lesson_id,
          );
          if (lesson) {
            return {
              type: "lesson" as const,
              id: lesson.id,
              courseId: subject.id,
              title: lesson.title,
              subtitle: `${subject.title} · Lesson ${lesson.position}`,
              iconName: "book",
            };
          }
        }
      }
      if (bookmark.subject_id) {
        const topic = subjectById(state, bookmark.subject_id);
        return topic && canAccessSubject(state, topic.course_id)
          ? {
              type: "subject" as const,
              id: topic.id,
              title: topic.title,
              subtitle: courseById(state, topic.course_id)?.title || "Module",
              iconName: "subjects",
            }
          : null;
      }
      if (bookmark.material_id) {
        const material = state.materials.find(
          (m) => m.id === bookmark.material_id,
        );
        return material && canAccessSubject(state, material.course_id)
          ? {
              type: "material" as const,
              id: material.id,
              title: material.title,
              subtitle:
                courseById(state, material.course_id)?.title || "Material",
              iconName: "file",
            }
          : null;
      }
      return null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Saved"
        title="Bookmarks"
        subtitle="Quick access to your saved subjects, lessons, modules, and study materials."
      />

      {items.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {items.map((item) => (
            <div
              key={`${item.type}-${item.id}`}
              className="p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                  <Icon name={item.iconName} size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {item.subtitle}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (item.type === "course") {
                      update({ selectedCourse: item.id, view: "subject" });
                    } else if (item.type === "lesson" && "courseId" in item) {
                      openLessonView(item.courseId, item.id);
                    } else if (item.type === "subject") {
                      viewTopicMaterials(item.id);
                    } else {
                      void previewMaterial(item.id);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => void toggleBookmark(item.type, item.id)}
                  aria-label="Remove bookmark"
                  className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 flex items-center justify-center"
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          iconName="bookmarks"
          title="No bookmarks yet"
          text="Save subjects, lessons, or study materials to access them quickly here."
          action={
            <button
              type="button"
              onClick={() => navigate("subjects")}
              className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
            >
              Go to My Subjects
            </button>
          }
        />
      )}
    </div>
  );
}

function NotificationsPage() {
  const { state, markRead, markAllRead } = useWorkspace();
  const unread = state.notifications.filter((item) => !item.read_at && !item.is_read).length;

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Updates"
        title="Notifications"
        subtitle="Deadline alerts and workspace updates."
        actions={
          unread > 0 ? (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Icon name="check" size={14} /> Mark all read
            </button>
          ) : undefined
        }
      />

      {state.notifications.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {state.notifications.map((item) => {
            const isRead = Boolean(item.read_at || item.is_read);
            const notifSubject = item.course_id
              ? courseById(state, item.course_id)
              : undefined;
            return (
              <div
                key={item.id}
                className={`p-4 flex items-start justify-between gap-4 ${
                  isRead ? "opacity-65" : ""
                }`}
              >
                <div className="min-w-0">
                  {notifSubject && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-[11px] font-semibold text-emerald-900 mb-1">
                      {formatSubjectLabel(notifSubject)}
                    </span>
                  )}
                  <p className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    {item.body || item.message}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1.5 tabular-nums">
                    {formatDateTime(item.created_at)}
                  </p>
                </div>
                {!isRead && (
                  <button
                    type="button"
                    onClick={() => void markRead(item.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Mark read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          iconName="notifications"
          title="You are all caught up"
          text="New notifications will appear here."
        />
      )}
    </div>
  );
}

function ProfilePage() {
  const { state, saveProfile, updatePassword, signOut } = useWorkspace();
  const profile = state.profile;
  const [saving, setSaving] = useState(false);

  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [passBusy, setPassBusy] = useState(false);
  const [passErr, setPassErr] = useState<string | null>(null);
  const [passOk, setPassOk] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(newPass);

  const submitProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    setSaving(true);
    await saveProfile({
      full_name: String(data.get("full_name") || ""),
      university: String(data.get("university") || ""),
      program: String(data.get("program") || ""),
      year_level: String(data.get("year_level") || ""),
      semester: String(data.get("semester") || ""),
    });
    setSaving(false);
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (passBusy) return;
    setPassErr(null);
    setPassOk(null);
    if (!strength.valid) {
      setPassErr(
        "Password must be at least 8 characters and include uppercase, lowercase, and a number.",
      );
      return;
    }
    if (newPass !== confirmPass) {
      setPassErr("Passwords do not match.");
      return;
    }
    setPassBusy(true);
    const res = await updatePassword(newPass);
    setPassBusy(false);
    if (!res.ok) {
      setPassErr(res.error || "Failed to update password.");
    } else {
      setPassOk("Your password has been updated.");
      setNewPass("");
      setConfirmPass("");
    }
  };

  return (
    <div className="space-y-7">
      <PageHead
        eyebrow="Account"
        title="Profile & security"
        subtitle="Manage your student details displayed on the dashboard and update your password."
      />

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-900 text-lime-300 font-bold text-xl flex items-center justify-center">
            {initials(currentUserName(state))}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {currentUserName(state)}
            </h2>
            <p className="text-xs text-slate-500 break-all mt-0.5">
              {state.user?.email}
            </p>
            <p className="text-xs font-semibold text-emerald-800 mt-2">
              {[profile?.program, profile?.year_level]
                .filter(Boolean)
                .join(" · ") || "Student Account"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
          >
            <Icon name="logout" size={14} /> Sign out
          </button>
        </aside>

        <div className="lg:col-span-8 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Student academic information"
              subtitle="Displayed on your Student Dashboard."
            />
            <form onSubmit={submitProfile} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="profileName"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="profileName"
                    name="full_name"
                    defaultValue={profile?.full_name || ""}
                    required
                    className="w-full h-10 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profileEmail"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="profileEmail"
                    value={state.user?.email || ""}
                    disabled
                    className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="profileUniversity"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    University
                  </label>
                  <input
                    id="profileUniversity"
                    name="university"
                    defaultValue={
                      profile?.university || "Quezon City University"
                    }
                    className="w-full h-10 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profileProgram"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Course / Degree program
                  </label>
                  <input
                    id="profileProgram"
                    name="program"
                    required
                    defaultValue={profile?.program || ""}
                    placeholder="e.g. BS Information Technology"
                    className="w-full h-10 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="profileYear"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Year level
                  </label>
                  <select
                    id="profileYear"
                    name="year_level"
                    required
                    defaultValue={profile?.year_level || ""}
                    className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
                  >
                    {[
                      "",
                      "1st Year",
                      "2nd Year",
                      "3rd Year",
                      "4th Year",
                      "5th Year",
                    ].map((v) => (
                      <option key={v} value={v}>
                        {v || "Select year level"}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="profileSem"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Semester
                  </label>
                  <select
                    id="profileSem"
                    name="semester"
                    defaultValue={profile?.semester || ""}
                    className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
                  >
                    {["", "First Semester", "Second Semester", "Summer"].map(
                      (v) => (
                        <option key={v} value={v}>
                          {v || "Select semester"}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save student profile"}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <SectionHead
              title="Password & security"
              subtitle="Update your account password anytime."
            />
            {passErr && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {passErr}
              </div>
            )}
            {passOk && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {passOk}
              </div>
            )}
            <form onSubmit={submitPassword} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="profNewPass"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="profNewPass"
                      type={showPass ? "text" : "password"}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full h-10 rounded-xl border border-slate-200 pl-3.5 pr-10 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((p) => !p)}
                      aria-label={showPass ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1.5 w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                    >
                      <Icon name={showPass ? "eyeOff" : "eye"} size={15} />
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="profConfirmPass"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Confirm password
                  </label>
                  <input
                    id="profConfirmPass"
                    type={showPass ? "text" : "password"}
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-10 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={passBusy}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                {passBusy ? "Updating password..." : "Update password"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

const DEVELOPER_EMAIL = "learningmanagementqcu@gmail.com";
const DEVELOPER_SMS = "098684240450";

function HelpPage() {
  const { state, setSearchOpen, copyDiagnostics, notify, showError } =
    useWorkspace();
  const [issueArea, setIssueArea] = useState("Bug / System Error");
  const [affectedArea, setAffectedArea] = useState("");
  const [problemMessage, setProblemMessage] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);

  const faqs = [
    [
      "How do I add my subjects or enroll in preconfigured courses?",
      "Open My Subjects from the sidebar and click Add subject to create your own, or Browse preconfigured courses to opt in to structured self-paced courses.",
    ],
    [
      "How do I track assignments, overdue tasks, and work logs?",
      "Add assignments with due dates inside Assignments & Tasks or any subject page. Use the Upcoming and Overdue tabs to track pending tasks, and click Submit work to record your notes or links.",
    ],
    [
      "How do I report an incorrect material or broken link?",
      "Click the flag button next to any material or inside a lesson view to submit a content quality report.",
    ],
    [
      "How do I update my name, course, or year level displayed on the dashboard?",
      "Open Profile & Security from the sidebar (or click the edit icon on your dashboard student info bar) to update your Name, Course, Year Level, or Semester.",
    ],
  ];

  const reportPayload = [
    `EduVance Problem Report`,
    `Category: ${issueArea}`,
    `Affected Page / Subject: ${affectedArea.trim() || "Not specified"}`,
    `Student: ${currentUserName(state)} (${state.user?.email || "No email"})`,
    ``,
    `Problem Details:`,
    problemMessage.trim() || "(Describe the issue you encountered here)",
    ...(includeDiagnostics
      ? [
          ``,
          `Diagnostics:`,
          `View=${state.view}, Subjects=${state.courses.length}, LoadErrors=${state.loadErrors.length}`,
        ]
      : []),
  ].join("\n");

  const emailHref = `mailto:${DEVELOPER_EMAIL}?subject=${encodeURIComponent(
    `[EduVance Support] ${issueArea}${affectedArea.trim() ? ` - ${affectedArea.trim()}` : ""}`,
  )}&body=${encodeURIComponent(reportPayload)}`;

  const smsHref = `sms:${DEVELOPER_SMS}?body=${encodeURIComponent(
    `EduVance Report (${issueArea})${affectedArea.trim() ? ` [${affectedArea.trim()}]` : ""}: ${
      problemMessage.trim() || "Please check an issue in EduVance."
    }`,
  )}`;

  const copyContact = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${label} copied`);
    } catch {
      showError("Clipboard permission denied.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Support"
        title="Help & documentation"
        subtitle="Quick answers on managing your subjects, lessons, materials, assignments, and reporting problems to the developer."
        actions={
          <a
            href="how-to.html?logged_in=1"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Icon name="book" size={14} /> Open user guide
          </a>
        }
      />

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Contact Developer / Report Problems */}
          <section className="rounded-2xl border border-emerald-200 bg-white p-6 space-y-5">
            <SectionHead
              title="Contact developer & report a problem"
              subtitle="Send bug reports, broken feature alerts, or support requests directly via Email or SMS."
            />

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                  Developer Email
                </p>
                <p className="text-sm font-bold text-slate-900 break-all">
                  {DEVELOPER_EMAIL}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`mailto:${DEVELOPER_EMAIL}?subject=${encodeURIComponent("[EduVance] Problem Report")}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Email now
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyContact(DEVELOPER_EMAIL, "Developer email")}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Copy email
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                  Developer SMS / Mobile
                </p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {DEVELOPER_SMS}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`sms:${DEVELOPER_SMS}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Send SMS
                  </a>
                  <a
                    href={`tel:${DEVELOPER_SMS}`}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Call
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyContact(DEVELOPER_SMS, "Developer mobile number")}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Copy number
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Compose a problem report (pre-fills your Email or SMS message)
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="devReportCategory"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Problem type
                  </label>
                  <select
                    id="devReportCategory"
                    value={issueArea}
                    onChange={(e) => setIssueArea(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="Bug / System Error">Bug / System Error</option>
                    <option value="Login / Account Issue">Login / Account Issue</option>
                    <option value="Subject / Lesson / File Upload">Subject / Lesson / File Upload</option>
                    <option value="UI / Mobile Display Problem">UI / Mobile Display Problem</option>
                    <option value="Suggestion / Feature Feedback">Suggestion / Feature Feedback</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="devReportPage"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Affected subject or page (optional)
                  </label>
                  <input
                    id="devReportPage"
                    value={affectedArea}
                    onChange={(e) => setAffectedArea(e.target.value)}
                    placeholder="e.g. My Subjects, Calendar, Material Upload"
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="devReportMessage"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Describe what happened
                </label>
                <textarea
                  id="devReportMessage"
                  rows={3}
                  value={problemMessage}
                  onChange={(e) => setProblemMessage(e.target.value)}
                  placeholder="Write what you clicked, what error showed up, and what you expected to happen..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDiagnostics}
                  onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                />
                Include non-sensitive workspace diagnostics in Email report
              </label>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <a
                  href={emailHref}
                  className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
                >
                  <Icon name="external" size={14} /> Send report via Email
                </a>
                <a
                  href={smsHref}
                  className="px-4 py-2.5 rounded-xl border border-emerald-800 bg-emerald-50 text-emerald-950 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5"
                >
                  <Icon name="flag" size={14} /> Send report via SMS
                </a>
                <button
                  type="button"
                  onClick={() => void copyContact(reportPayload, "Formatted report text")}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Copy report message
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <SectionHead title="Frequently asked questions" />
            {faqs.map(([q, a]) => (
              <details
                key={q}
                className="rounded-xl border border-slate-200 p-4 open:bg-slate-50/70"
              >
                <summary className="text-sm font-semibold text-slate-900 cursor-pointer">
                  {q}
                </summary>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">{a}</p>
              </details>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <SectionHead
              title="My submitted material reports"
              subtitle="Track accuracy and quality issues you reported for review."
            />
            {state.contentReports.length ? (
              <div className="divide-y divide-slate-100">
                {state.contentReports.map((report) => (
                  <div key={report.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        {report.issue_category.replace(/_/g, " ")} ·{" "}
                        {formatSubjectLabel(courseById(state, report.course_id))}
                      </p>
                      <p className="text-xs text-slate-600 mt-1">{report.description}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase shrink-0">
                      {report.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No content quality reports submitted yet.
              </p>
            )}
          </section>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Quick search</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Press Ctrl+K anywhere in EduVance to jump directly to a subject,
              lesson, assignment, or study document.
            </p>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open search
            </button>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Diagnostic summary
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Copy a non-sensitive diagnostic summary to attach when emailing{" "}
              {DEVELOPER_EMAIL}.
            </p>
            <button
              type="button"
              onClick={() => void copyDiagnostics()}
              className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Copy summary
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function WorkspacePages() {
  const { state } = useWorkspace();

  const page = useMemo(() => {
    switch (state.view) {
      case "dashboard":
        return <DashboardPage />;
      case "subjects":
        return <SubjectsPage />;
      case "subject":
        return <SubjectDetailPage />;
      case "materials":
        return <MaterialsPage />;
      case "activities":
        return <ActivitiesPage />;
      case "calendar":
        return <CalendarPage />;
      case "notes":
        return <NotesPage />;
      case "progress":
        return <ProgressPage />;
      case "bookmarks":
        return <BookmarksPage />;
      case "notifications":
        return <NotificationsPage />;
      case "profile":
        return <ProfilePage />;
      case "help":
        return <HelpPage />;
      default:
        return <DashboardPage />;
    }
  }, [state.view]);

  return (
    <>
      <SchemaNotice />
      {page}
    </>
  );
}
