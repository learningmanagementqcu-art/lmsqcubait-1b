import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function PageHead({ title, subtitle, actions, eyebrow = "Learning workspace" }: { title: string; subtitle: string; actions?: ReactNode; eyebrow?: string }) {
  return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="page-subtitle">{subtitle}</p></div>{actions ? <div className="head-actions">{actions}</div> : null}</div>;
}

export function EmptyState({ iconName, title, text, action, compact = false }: { iconName: string; title: string; text: string; action?: ReactNode; compact?: boolean }) {
  return <div className="empty" style={compact ? { border: 0, background: "transparent", padding: "30px 18px" } : undefined}><div className="empty-icon"><Icon name={iconName} size={23} /></div><h3>{title}</h3><p>{text}</p>{action}</div>;
}

export function StatCard({ label, value, iconName, note }: { label: string; value: ReactNode; iconName: string; note: string }) {
  return <div className="card stat"><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon name={iconName} size={17} /></span></div><strong>{value}</strong><small>{note}</small></div>;
}

export function ProgressBar({ state, courseId, hero = false }: { state: { progress: { lesson_id: string; completed: boolean }[]; courses: { id: string; lms_lessons?: { id: string }[] }[] }; courseId: string; hero?: boolean }) {
  const course = state.courses.find((item) => item.id === courseId);
  const total = course?.lms_lessons?.length || 0;
  const done = new Set(state.progress.filter((item) => item.completed).map((item) => item.lesson_id));
  const completed = course?.lms_lessons?.filter((lesson) => done.has(lesson.id)).length || 0;
  const value = total ? Math.round((completed / total) * 100) : 0;
  return <><div className="progress-track"><span style={{ width: `${value}%` }} /></div>{!hero && <div className="row between" style={{ marginTop: 7, color: "var(--muted)", fontSize: 11 }}><span>{completed} of {total} lessons</span><strong style={{ color: "var(--ink)" }}>{value}%</strong></div>}</>;
}

export function SectionHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="section-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>;
}
