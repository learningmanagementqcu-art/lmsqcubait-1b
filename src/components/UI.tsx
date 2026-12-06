import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function PageHead({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-7">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-xs font-semibold tracking-wide text-emerald-800 mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}

export function EmptyState({
  iconName,
  title,
  text,
  action,
  compact = false,
}: {
  iconName: string;
  title: string;
  text: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center rounded-2xl ${
        compact
          ? "py-8 px-4"
          : "border border-dashed border-slate-200 bg-white py-12 px-6"
      }`}
    >
      <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center mb-3.5">
        <Icon name={iconName} size={22} />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-500 max-w-md leading-relaxed">
        {text}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  iconName,
  note,
}: {
  label: string;
  value: ReactNode;
  iconName: string;
  note: string;
}) {
  return (
    <div className="card-3d rounded-2xl border border-slate-200/90 bg-white p-5">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
        <span className="truncate">{label}</span>
        <span className="w-8 h-8 rounded-lg bg-slate-100 text-emerald-800 flex items-center justify-center shrink-0">
          <Icon name={iconName} size={16} />
        </span>
      </div>
      <div className="mt-3 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
        {value}
      </div>
      <p className="mt-1.5 text-xs text-slate-500 truncate">{note}</p>
    </div>
  );
}

export function ProgressBar({
  state,
  courseId,
  hero = false,
  studentId,
}: {
  state: {
    user?: { id: string } | null;
    progress: { lesson_id: string; completed: boolean; student_id?: string }[];
    courses: { id: string; lms_lessons?: { id: string }[] }[];
  };
  courseId: string;
  hero?: boolean;
  studentId?: string;
}) {
  const subject = state.courses.find((item) => item.id === courseId);
  const total = subject?.lms_lessons?.length || 0;
  const targetUser = studentId || state.user?.id;
  const done = new Set(
    state.progress
      .filter(
        (item) =>
          item.completed && (!item.student_id || !targetUser || item.student_id === targetUser),
      )
      .map((item) => item.lesson_id),
  );
  const completed =
    subject?.lms_lessons?.filter((lesson) => done.has(lesson.id)).length || 0;
  const value = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div>
      <div
        className={`w-full h-2 rounded-full overflow-hidden ${
          hero ? "bg-white/15" : "bg-slate-100"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            hero ? "bg-lime-300" : "bg-emerald-700"
          }`}
          style={{ width: `${value}%` }}
        />
      </div>
      {!hero && (
        <div className="flex items-center justify-between mt-2 text-xs text-slate-500 tabular-nums">
          <span>
            {completed} of {total} lesson{total === 1 ? "" : "s"}
          </span>
          <strong className="font-semibold text-slate-900">{value}%</strong>
        </div>
      )}
    </div>
  );
}

export function SectionHead({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4 mb-4">
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-slate-900 tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        )}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
