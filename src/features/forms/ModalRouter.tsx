import { useEffect, useState, type FormEvent } from "react";
import { useWorkspace } from "../../app/WorkspaceContext";
import {
  activityById,
  attemptsForAssessment,
  canAccessSubject,
  canManageSubject,
  certificateForCourse,
  courseById,
  isBookmarked,
  mySubjects,
  questionsForAssessment,
  submissionFor,
} from "../../domain/lms";
import type { CatalogCourse, ContentIssueCategory } from "../../domain/types";
import { formatDateTime, localDateTimeValue } from "../../lib/format";
import { signedMaterialUrl } from "../../services/materials";
import type { AssessmentSubmitResponse } from "../../services/api";
import { Icon } from "../../components/Icon";
import { EmptyState } from "../../components/UI";
import { Modal, ModalActions } from "../../components/Modal";

const YEARS = [
  "",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "5th Year",
];
const SEMESTERS = ["", "First Semester", "Second Semester", "Summer"];
const SUBJECT_CATEGORIES = [
  "Major Subject",
  "Minor Subject",
  "General Education",
  "Elective",
  "Laboratory",
  "Capstone / Thesis",
  "General",
];
const ACTIVITY_TYPES = [
  { value: "assignment", label: "Assignment" },
  { value: "quiz", label: "Quiz" },
  { value: "project", label: "Project" },
  { value: "exam", label: "Exam / Midterm / Final" },
  { value: "lab", label: "Laboratory Activity" },
];
const MATERIAL_TYPES = [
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

function text(data: FormData, key: string): string {
  return String(data.get(key) || "");
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none";
const labelCls = "block text-xs font-semibold text-slate-700 mb-1.5";
const btnPrimary =
  "px-4 py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap";
const btnSecondary =
  "px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap";

function MySubjectOptions() {
  const { state } = useWorkspace();
  const list = mySubjects(state);
  return (
    <>
      {list.map((subject) => (
        <option value={subject.id} key={subject.id}>
          {subject.department ? `${subject.department} — ` : ""}
          {subject.title}
        </option>
      ))}
    </>
  );
}

function TopicOptions({ subjectId }: { subjectId: string }) {
  const { state } = useWorkspace();
  return (
    <>
      <option value="">No specific module</option>
      {state.subjects
        .filter((topic) => !subjectId || topic.course_id === subjectId)
        .map((topic) => (
          <option value={topic.id} key={topic.id}>
            {topic.title}
          </option>
        ))}
    </>
  );
}

function SubjectRecordForm({ id }: { id?: string }) {
  const { state, saveSubjectRecord, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const existing = id ? courseById(state, id) : undefined;
  const profile = state.profile;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveSubjectRecord({
      id,
      title: text(data, "title"),
      department: text(data, "department"),
      category: text(data, "category"),
      level: text(data, "level"),
      university: text(data, "university"),
      program: text(data, "program"),
      year_level: text(data, "year_level"),
      semester: text(data, "semester"),
      description: text(data, "description"),
    });
    setBusy(false);
  };

  return (
    <Modal title={id ? "Edit subject" : "Add subject"} onClose={closeModal} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="subjectRecTitle" className={labelCls}>
              Subject name
            </label>
            <input
              id="subjectRecTitle"
              name="title"
              required
              maxLength={120}
              defaultValue={existing?.title || ""}
              placeholder="e.g. Information Assurance and Security 1"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="subjectRecCode" className={labelCls}>
              Subject code (optional)
            </label>
            <input
              id="subjectRecCode"
              name="department"
              maxLength={30}
              defaultValue={existing?.department || ""}
              placeholder="e.g. IT 302"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="subjectRecCategory" className={labelCls}>
              Category
            </label>
            <select
              id="subjectRecCategory"
              name="category"
              defaultValue={existing?.category || "Major Subject"}
              className={inputCls}
            >
              {SUBJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="subjectRecYear" className={labelCls}>
              Year level
            </label>
            <select
              id="subjectRecYear"
              name="year_level"
              defaultValue={existing?.year_level || profile?.year_level || ""}
              className={inputCls}
            >
              {YEARS.map((v) => (
                <option value={v} key={v}>
                  {v || "Current year"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="subjectRecSem" className={labelCls}>
              Semester
            </label>
            <select
              id="subjectRecSem"
              name="semester"
              defaultValue={existing?.semester || profile?.semester || ""}
              className={inputCls}
            >
              {SEMESTERS.map((v) => (
                <option value={v} key={v}>
                  {v || "Current semester"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="subjectRecProgram" className={labelCls}>
              Course / Program
            </label>
            <input
              id="subjectRecProgram"
              name="program"
              defaultValue={existing?.program || profile?.program || ""}
              placeholder="e.g. BS Information Technology"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="subjectRecLevel" className={labelCls}>
              Units / Difficulty
            </label>
            <input
              id="subjectRecLevel"
              name="level"
              defaultValue={existing?.level || "3 Units"}
              placeholder="e.g. 3 Units"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="subjectRecUniv" className={labelCls}>
              University
            </label>
            <input
              id="subjectRecUniv"
              name="university"
              defaultValue={
                existing?.university ||
                profile?.university ||
                "Quezon City University"
              }
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label htmlFor="subjectRecDesc" className={labelCls}>
            Schedule, instructor name, or overview (optional)
          </label>
          <textarea
            id="subjectRecDesc"
            name="description"
            rows={3}
            defaultValue={existing?.description || ""}
            placeholder="e.g. Mon/Thu 10:00 AM - 12:00 PM · Room 304 · Core subject notes"
            className={inputCls}
          />
        </div>

        <ModalActions>
          <button type="button" className={btnSecondary} onClick={closeModal}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy ? "Saving..." : id ? "Save changes" : "Add subject"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function TopicForm({ courseId }: { courseId?: string }) {
  const { state, saveTopic, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const subjects = mySubjects(state);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveTopic({
      course_id: text(data, "course_id"),
      title: text(data, "title"),
      code: text(data, "code"),
      description: text(data, "description"),
      year_level: text(data, "year_level"),
      semester: text(data, "semester"),
    });
    setBusy(false);
  };

  return (
    <Modal title="Add topic module" onClose={closeModal}>
      {subjects.length === 0 ? (
        <EmptyState
          iconName="courses"
          title="No subjects yet"
          text="Add a subject first before organizing topic modules."
          action={
            <button type="button" className={btnPrimary} onClick={closeModal}>
              Close
            </button>
          }
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="topicSubject" className={labelCls}>
              Subject
            </label>
            <select
              id="topicSubject"
              name="course_id"
              required
              defaultValue={courseId || subjects[0]?.id || ""}
              className={inputCls}
            >
              <MySubjectOptions />
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="topicTitle" className={labelCls}>
                Module / Topic title
              </label>
              <input
                id="topicTitle"
                name="title"
                required
                placeholder="e.g. Week 1–3: Database Normalization"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="topicCode" className={labelCls}>
                Module code (optional)
              </label>
              <input
                id="topicCode"
                name="code"
                placeholder="e.g. MOD-01"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label htmlFor="topicDesc" className={labelCls}>
              Notes / description
            </label>
            <textarea
              id="topicDesc"
              name="description"
              rows={3}
              placeholder="Topics covered in this module"
              className={inputCls}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="topicYear" className={labelCls}>
                Year level
              </label>
              <select
                id="topicYear"
                name="year_level"
                defaultValue={state.profile?.year_level || ""}
                className={inputCls}
              >
                {YEARS.map((v) => (
                  <option value={v} key={v}>
                    {v || "Not specified"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="topicSem" className={labelCls}>
                Semester
              </label>
              <select
                id="topicSem"
                name="semester"
                defaultValue={state.profile?.semester || ""}
                className={inputCls}
              >
                {SEMESTERS.map((v) => (
                  <option value={v} key={v}>
                    {v || "Not specified"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ModalActions>
            <button type="button" className={btnSecondary} onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? "Saving..." : "Add module"}
            </button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}

function LessonForm({
  courseId,
  lessonId,
}: {
  courseId: string;
  lessonId?: string;
}) {
  const { state, saveLesson, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const subject = courseById(state, courseId);
  const lesson = lessonId
    ? subject?.lms_lessons?.find((l) => l.id === lessonId)
    : undefined;
  const count = subject?.lms_lessons?.length || 0;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveLesson(courseId, {
      id: lessonId,
      title: text(data, "title"),
      content: text(data, "content"),
      position: Number(data.get("position")) || count + 1,
      duration_minutes: Number(data.get("duration_minutes")) || 0,
    });
    setBusy(false);
  };

  return (
    <Modal title={lessonId ? "Edit lesson" : "Add lesson"} onClose={closeModal} wide>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="lessonTitle" className={labelCls}>
            Lesson / Topic title
          </label>
          <input
            id="lessonTitle"
            name="title"
            required
            defaultValue={lesson?.title || ""}
            placeholder="e.g. Lesson 1: CIA Triad and Security Controls"
            className={inputCls}
          />
        </div>

        <div>
          <label htmlFor="lessonContent" className={labelCls}>
            Lesson notes &amp; study summary
          </label>
          <textarea
            id="lessonContent"
            name="content"
            required
            rows={7}
            defaultValue={lesson?.content || ""}
            placeholder="Write key concepts, study notes, definitions, or reading highlights"
            className={inputCls}
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lessonPosition" className={labelCls}>
              Lesson order
            </label>
            <input
              id="lessonPosition"
              name="position"
              type="number"
              min="1"
              defaultValue={lesson?.position || count + 1}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="lessonDuration" className={labelCls}>
              Estimated study time (minutes)
            </label>
            <input
              id="lessonDuration"
              name="duration_minutes"
              type="number"
              min="0"
              defaultValue={lesson?.duration_minutes ?? 20}
              className={inputCls}
            />
          </div>
        </div>

        <ModalActions>
          <button type="button" className={btnSecondary} onClick={closeModal}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy ? "Saving..." : lessonId ? "Save lesson" : "Add lesson"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function MaterialForm({ defaultCourseId }: { defaultCourseId?: string }) {
  const { state, saveMaterial, closeModal } = useWorkspace();
  const availableSubjects = mySubjects(state);
  const [subjectId, setSubjectId] = useState(
    defaultCourseId || availableSubjects[0]?.id || "",
  );
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveMaterial({
      course_id: text(data, "course_id"),
      subject_id: text(data, "subject_id"),
      title: text(data, "title"),
      description: text(data, "description"),
      material_type: text(data, "material_type"),
      external_url: text(data, "external_url"),
      file:
        data.get("file") instanceof File ? (data.get("file") as File) : null,
    });
    setBusy(false);
  };

  return (
    <Modal title="Upload study material" onClose={closeModal} wide>
      {availableSubjects.length === 0 ? (
        <EmptyState
          iconName="courses"
          title="No subjects added yet"
          text="Add a subject in My Subjects first before uploading study materials."
          action={
            <button type="button" className={btnPrimary} onClick={closeModal}>
              Close
            </button>
          }
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="materialSubjectParent" className={labelCls}>
                Subject
              </label>
              <select
                id="materialSubjectParent"
                name="course_id"
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={inputCls}
              >
                <MySubjectOptions />
              </select>
            </div>
            <div>
              <label htmlFor="materialTopic" className={labelCls}>
                Topic module (optional)
              </label>
              <select
                id="materialTopic"
                name="subject_id"
                className={inputCls}
              >
                <TopicOptions subjectId={subjectId} />
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="materialTitle" className={labelCls}>
              Title
            </label>
            <input
              id="materialTitle"
              name="title"
              required
              placeholder="e.g. Week 4 Lecture Slides or Midterm Reviewer"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="materialDescription" className={labelCls}>
              Description (optional)
            </label>
            <textarea
              id="materialDescription"
              name="description"
              rows={2}
              placeholder="Summary or key topics inside this file"
              className={inputCls}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="materialType" className={labelCls}>
                Material type
              </label>
              <select
                id="materialType"
                name="material_type"
                className={inputCls}
              >
                {MATERIAL_TYPES.map((type) => (
                  <option value={type} key={type}>
                    {type[0].toUpperCase() + type.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="materialUrl" className={labelCls}>
                External URL (optional)
              </label>
              <input
                id="materialUrl"
                name="external_url"
                type="url"
                placeholder="https://..."
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label htmlFor="materialFile" className={labelCls}>
              File attachment (optional, max 20 MB)
            </label>
            <input
              id="materialFile"
              name="file"
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif"
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-700 file:font-semibold hover:file:bg-slate-200"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Files are stored privately in your Supabase cloud storage.
            </p>
          </div>

          <ModalActions>
            <button type="button" className={btnSecondary} onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              <Icon name="upload" size={14} />
              {busy ? "Uploading..." : "Upload material"}
            </button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}

function ActivityForm({
  id,
  defaultCourseId,
}: {
  id?: string;
  defaultCourseId?: string;
}) {
  const { state, saveActivity, closeModal } = useWorkspace();
  const subjects = mySubjects(state);
  const existing = id ? activityById(state, id) : undefined;
  const [subjectId, setSubjectId] = useState(
    existing?.course_id || defaultCourseId || subjects[0]?.id || "",
  );
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveActivity({
      id,
      course_id: text(data, "course_id"),
      subject_id: text(data, "subject_id"),
      title: text(data, "title"),
      description: text(data, "description"),
      activity_type: text(data, "activity_type"),
      due_at: text(data, "due_at"),
      max_points: Number(data.get("max_points")),
    });
    setBusy(false);
  };

  return (
    <Modal
      title={id ? "Edit assignment / academic task" : "Add assignment / academic task"}
      onClose={closeModal}
      wide
    >
      {subjects.length === 0 ? (
        <EmptyState
          iconName="courses"
          title="No subjects yet"
          text="Add a subject first in My Subjects so you can attach assignments and deadlines to it."
          action={
            <button type="button" className={btnPrimary} onClick={closeModal}>
              Close
            </button>
          }
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="actSubjectParent" className={labelCls}>
                Subject
              </label>
              <select
                id="actSubjectParent"
                name="course_id"
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={inputCls}
              >
                <MySubjectOptions />
              </select>
            </div>
            <div>
              <label htmlFor="actTopic" className={labelCls}>
                Topic module (optional)
              </label>
              <select
                id="actTopic"
                name="subject_id"
                defaultValue={existing?.subject_id || ""}
                className={inputCls}
              >
                <TopicOptions subjectId={subjectId} />
              </select>
            </div>
            <div>
              <label htmlFor="actType" className={labelCls}>
                Task type
              </label>
              <select
                id="actType"
                name="activity_type"
                defaultValue={existing?.activity_type || "assignment"}
                className={inputCls}
              >
                {ACTIVITY_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="actTitle" className={labelCls}>
              Assignment or task title
            </label>
            <input
              id="actTitle"
              name="title"
              required
              defaultValue={existing?.title || ""}
              placeholder="e.g. Lab Exercise 2: Network Security Audit"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="actInstructions" className={labelCls}>
              Requirements / notes
            </label>
            <textarea
              id="actInstructions"
              name="description"
              required
              rows={4}
              defaultValue={existing?.description || ""}
              placeholder="Rubric, requirements, deliverables, or study notes"
              className={inputCls}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="actDeadline" className={labelCls}>
                Due date &amp; time
              </label>
              <input
                id="actDeadline"
                name="due_at"
                type="datetime-local"
                required
                defaultValue={
                  existing?.due_at
                    ? localDateTimeValue(new Date(existing.due_at))
                    : localDateTimeValue(new Date(Date.now() + 7 * 86400000))
                }
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="actPoints" className={labelCls}>
                Maximum score
              </label>
              <input
                id="actPoints"
                name="max_points"
                type="number"
                min="1"
                defaultValue={existing?.max_points || 100}
                required
                className={inputCls}
              />
            </div>
          </div>

          <ModalActions>
            <button type="button" className={btnSecondary} onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? "Saving..." : id ? "Save changes" : "Add assignment"}
            </button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}

function AnnouncementForm({ defaultCourseId }: { defaultCourseId?: string }) {
  const { state, saveAnnouncement, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const subjects = mySubjects(state);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveAnnouncement({
      course_id: text(data, "course_id"),
      title: text(data, "title"),
      content: text(data, "content"),
    });
    setBusy(false);
  };

  return (
    <Modal title="Add study note" onClose={closeModal}>
      {subjects.length === 0 ? (
        <EmptyState
          iconName="courses"
          title="No subjects yet"
          text="Add a subject first before saving subject study notes."
          action={
            <button type="button" className={btnPrimary} onClick={closeModal}>
              Close
            </button>
          }
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="noteSubject" className={labelCls}>
              Subject
            </label>
            <select
              id="noteSubject"
              name="course_id"
              required
              defaultValue={defaultCourseId || subjects[0]?.id || ""}
              className={inputCls}
            >
              <MySubjectOptions />
            </select>
          </div>

          <div>
            <label htmlFor="noteTitle" className={labelCls}>
              Note title
            </label>
            <input
              id="noteTitle"
              name="title"
              required
              placeholder="e.g. Midterm Exam Coverage & Key Formulas"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="noteContent" className={labelCls}>
              Note details
            </label>
            <textarea
              id="noteContent"
              name="content"
              required
              rows={4}
              placeholder="Write your study note, reminder, or class takeaway"
              className={inputCls}
            />
          </div>

          <ModalActions>
            <button type="button" className={btnSecondary} onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? "Saving..." : "Save note"}
            </button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}

function EventForm() {
  const { saveEvent, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveEvent({
      title: text(data, "title"),
      description: text(data, "description"),
      starts_at: text(data, "starts_at"),
      ends_at: text(data, "ends_at"),
      course_id: text(data, "course_id"),
    });
    setBusy(false);
  };

  return (
    <Modal title="Add calendar event" onClose={closeModal}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="eventTitle" className={labelCls}>
            Title
          </label>
          <input
            id="eventTitle"
            name="title"
            required
            placeholder="e.g. Study session, Quiz, Group defense"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="eventDesc" className={labelCls}>
            Description
          </label>
          <textarea
            id="eventDesc"
            name="description"
            rows={3}
            placeholder="Room, study focus, or checklist"
            className={inputCls}
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="eventStart" className={labelCls}>
              Starts at
            </label>
            <input
              id="eventStart"
              name="starts_at"
              type="datetime-local"
              defaultValue={localDateTimeValue()}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="eventEnd" className={labelCls}>
              Ends at (optional)
            </label>
            <input
              id="eventEnd"
              name="ends_at"
              type="datetime-local"
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label htmlFor="eventSubject" className={labelCls}>
            Subject (optional)
          </label>
          <select id="eventSubject" name="course_id" className={inputCls}>
            <option value="">Personal study schedule</option>
            <MySubjectOptions />
          </select>
        </div>
        <ModalActions>
          <button type="button" className={btnSecondary} onClick={closeModal}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy ? "Saving..." : "Add event"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function SubmissionForm({ activityId }: { activityId: string }) {
  const { state, saveSubmission, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const activity = activityById(state, activityId);

  if (!activity || !canAccessSubject(state, activity.course_id)) return null;

  const submission = submissionFor(state, activityId);
  const subjectTitle = courseById(state, activity.course_id)?.title || "Subject";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await saveSubmission(activityId, text(data, "content"));
    setBusy(false);
  };

  return (
    <Modal
      title={submission ? "Update work log" : "Submit assignment work"}
      onClose={closeModal}
      wide
    >
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 mb-4">
        <p className="text-xs font-semibold text-emerald-800">{subjectTitle}</p>
        <p className="text-sm font-bold text-slate-900 mt-0.5">{activity.title}</p>
        <p className="text-xs text-slate-500 mt-1 tabular-nums">
          Due {formatDateTime(activity.due_at)} · Maximum{" "}
          {activity.max_points || 100} points
        </p>
        {activity.description && (
          <p className="text-sm text-slate-700 mt-3 whitespace-pre-wrap leading-relaxed">
            {activity.description}
          </p>
        )}
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="subContent" className={labelCls}>
            Your solution notes, file link, or completion summary
          </label>
          <textarea
            id="subContent"
            name="content"
            required
            rows={5}
            defaultValue={submission?.content || ""}
            placeholder="Paste your answer, Google Drive/GitHub link, or study notes"
            className={inputCls}
          />
        </div>

        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Icon name="lock" size={13} className="text-emerald-700" />
          Verified scores are computed automatically by backend assessments and cannot be manually altered.
        </p>

        <ModalActions>
          <button type="button" className={btnSecondary} onClick={closeModal}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy
              ? "Saving..."
              : submission
                ? "Save changes"
                : "Submit work"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function CatalogModal() {
  const { loadCatalogCourses, enrollInCourse, closeModal } = useWorkspace();
  const [items, setItems] = useState<CatalogCourse[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadCatalogCourses().then((list) => {
      if (active) {
        setItems(list);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [loadCatalogCourses]);

  const handleEnroll = async (courseId: string) => {
    if (enrollingId) return;
    setEnrollingId(courseId);
    const ok = await enrollInCourse(courseId);
    setEnrollingId(null);
    if (ok) {
      setItems((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, already_enrolled: true } : c)),
      );
    }
  };

  const trimmedQuery = query.trim().toLowerCase();
  const filteredItems = items.filter((course) => {
    if (!trimmedQuery) return true;
    return `${course.title} ${course.description || ""} ${course.department || ""} ${course.category || ""} ${course.program || ""}`
      .toLowerCase()
      .includes(trimmedQuery);
  });

  return (
    <Modal title="Browse preconfigured subjects" onClose={closeModal} wide>
      <p className="text-xs text-slate-600 mb-3 leading-relaxed">
        Enroll independently in any verified self-paced course below. Course lessons, materials, and checkpoint quizzes unlock immediately upon enrollment.
      </p>

      {!loading && items.length > 0 && (
        <div className="relative mb-4">
          <Icon name="search" size={15} className="absolute left-3.5 top-3 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search preconfigured subjects by title, code, or category..."
            aria-label="Search preconfigured subjects"
            className="w-full h-10 rounded-xl border border-slate-200 bg-white pl-9 pr-14 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-2 px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-emerald-800 animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          iconName="courses"
          title="No preconfigured courses available right now"
          text="You can create and organize your own semester subjects directly from My Subjects."
          compact
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          iconName="search"
          title="No matching preconfigured courses"
          text="Try a different keyword or clear the search filter."
          compact
        />
      ) : (
        <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
          {filteredItems.map((course) => (
            <div
              key={course.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-800">
                  {[course.department, course.category, `${course.lesson_count} lessons`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {course.title}
                </p>
                {course.description && (
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {course.description}
                  </p>
                )}
              </div>
              <div className="shrink-0">
                {course.already_enrolled ? (
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1">
                    <Icon name="check" size={13} /> Enrolled
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={enrollingId === course.id}
                    onClick={() => void handleEnroll(course.id)}
                    className={btnPrimary}
                  >
                    {enrollingId === course.id ? "Enrolling..." : "Enroll self-paced"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ModalActions>
        <button type="button" className={btnSecondary} onClick={closeModal}>
          Close
        </button>
      </ModalActions>
    </Modal>
  );
}

function QuizModal({ assessmentId }: { assessmentId: string }) {
  const { state, submitAssessment, closeModal, openModal } = useWorkspace();
  const assessment = state.assessments.find((a) => a.id === assessmentId);
  const questions = questionsForAssessment(state, assessmentId);
  const history = attemptsForAssessment(state, assessmentId);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AssessmentSubmitResponse | null>(null);

  if (!assessment || !canAccessSubject(state, assessment.course_id)) return null;

  const allAnswered =
    questions.length > 0 &&
    questions.every((q) => Boolean(answers[q.id]?.trim()));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !allAnswered) return;
    setBusy(true);
    const res = await submitAssessment(assessmentId, answers);
    setBusy(false);
    if (res) {
      setResult(res);
    }
  };

  return (
    <Modal title={assessment.title} onClose={closeModal} wide>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pb-3 mb-4 border-b border-slate-100">
        <span className="font-semibold text-emerald-800">
          Passing score: {assessment.passing_score}% · {assessment.time_limit_minutes} min · Backend graded
        </span>
        <button
          type="button"
          onClick={() =>
            openModal({
              type: "content-report",
              courseId: assessment.course_id,
              assessmentId: assessment.id,
              targetTitle: assessment.title,
            })
          }
          className="text-xs font-semibold text-slate-600 hover:text-amber-700 inline-flex items-center gap-1"
        >
          <Icon name="flag" size={13} /> Report question issue
        </button>
      </div>

      {result ? (
        <div className="space-y-4">
          <div
            className={`rounded-xl border p-4 ${
              result.passed
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider">
              {result.passed ? "Assessment Passed" : "Keep Studying — Try Again"}
            </p>
            <p className="text-2xl font-bold mt-1 tabular-nums">
              {result.score} / {result.max_score} ({result.percentage}%)
            </p>
            <p className="text-xs mt-1">
              Server-verified attempt recorded to your assessment history.
            </p>
          </div>

          <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
            {result.question_results.map((qr, idx) => {
              const q = questions.find((item) => item.id === qr.question_id);
              return (
                <div
                  key={qr.question_id}
                  className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1"
                >
                  <p className="font-semibold text-slate-900">
                    {idx + 1}. {q?.prompt || "Question"}
                  </p>
                  <p
                    className={
                      qr.is_correct
                        ? "text-emerald-700 font-semibold"
                        : "text-red-700 font-semibold"
                    }
                  >
                    {qr.is_correct ? "✓ Correct" : "✗ Incorrect"} · Your answer:{" "}
                    {qr.submitted || "None"} ({qr.points_earned}/{qr.points_possible} pts)
                  </p>
                  <p className="text-slate-600">{qr.explanation}</p>
                </div>
              );
            })}
          </div>

          <ModalActions>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setResult(null);
                setAnswers({});
              }}
            >
              Retake assessment
            </button>
            <button type="button" className={btnPrimary} onClick={closeModal}>
              Done
            </button>
          </ModalActions>
        </div>
      ) : questions.length === 0 ? (
        <EmptyState
          iconName="activities"
          title="No questions configured yet"
          text="This assessment does not have active questions yet."
          compact
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {assessment.description && (
            <p className="text-xs text-slate-600">{assessment.description}</p>
          )}
          <div className="space-y-4 max-h-[48vh] overflow-y-auto pr-1">
            {questions.map((question, idx) => (
              <fieldset
                key={question.id}
                className="rounded-xl border border-slate-200 p-4 space-y-2.5"
              >
                <legend className="text-sm font-semibold text-slate-900 px-1">
                  {idx + 1}. {question.prompt}{" "}
                  <span className="text-xs font-normal text-slate-500">
                    ({question.points} pt{question.points === 1 ? "" : "s"})
                  </span>
                </legend>
                <div className="space-y-2">
                  {(Array.isArray(question.options) ? question.options : []).map(
                    (option) => {
                      const selected = answers[question.id] === option;
                      return (
                        <label
                          key={option}
                          className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            selected
                              ? "border-emerald-700 bg-emerald-50 text-emerald-950 font-semibold"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${question.id}`}
                            value={option}
                            checked={selected}
                            onChange={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [question.id]: option,
                              }))
                            }
                            className="accent-emerald-800"
                          />
                          <span>{option}</span>
                        </label>
                      );
                    },
                  )}
                </div>
              </fieldset>
            ))}
          </div>

          {history.length > 0 && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              Previous attempts: {history.length} · Best verified score:{" "}
              {Math.max(...history.map((h) => h.percentage))}%
            </p>
          )}

          <ModalActions>
            <button type="button" className={btnSecondary} onClick={closeModal}>
              Cancel
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={busy || !allAnswered}
            >
              {busy ? "Scoring on server..." : "Submit answers"}
            </button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}

function CertificateModal({ courseId }: { courseId: string }) {
  const { state, closeModal } = useWorkspace();
  const cert = certificateForCourse(state, courseId);
  if (!cert) return null;

  return (
    <Modal title="Verified completion certificate" onClose={closeModal} wide>
      <div className="rounded-2xl border-2 border-emerald-800/30 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-lime-300 text-emerald-950 mx-auto flex items-center justify-center">
          <Icon name="award" size={24} />
        </div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-lime-300">
          EduVance Verified Completion
        </p>
        <h3 className="text-2xl font-bold">{cert.student_name}</h3>
        <p className="text-xs text-emerald-100/85">
          has satisfied all verified lesson milestones and backend assessment criteria for
        </p>
        <p className="text-lg font-bold text-lime-200">{cert.course_title}</p>
        <div className="pt-4 border-t border-white/15 flex flex-wrap justify-center gap-6 text-xs text-emerald-100/90 tabular-nums">
          <span>Verified Progress: {cert.verified_progress_pct}%</span>
          <span>Assessment Score: {cert.verified_assessment_pct}%</span>
          <span>Issued: {formatDateTime(cert.issued_at)}</span>
        </div>
        <p className="text-[11px] font-mono text-lime-300/90 pt-1">
          Verification Serial: {cert.certificate_code}
        </p>
      </div>
      <ModalActions>
        <button type="button" className={btnPrimary} onClick={closeModal}>
          Close
        </button>
      </ModalActions>
    </Modal>
  );
}

function ContentReportModal({
  courseId,
  materialId,
  lessonId,
  assessmentId,
  targetTitle,
}: {
  courseId: string;
  materialId?: string;
  lessonId?: string;
  assessmentId?: string;
  targetTitle?: string;
}) {
  const { submitContentReport, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    await submitContentReport({
      courseId,
      materialId,
      lessonId,
      assessmentId,
      issueCategory: text(data, "issueCategory") as ContentIssueCategory,
      description: text(data, "description"),
    });
    setBusy(false);
  };

  return (
    <Modal title="Report incorrect material or question" onClose={closeModal}>
      <form onSubmit={submit} className="space-y-4">
        {targetTitle && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            Reporting item: <strong>{targetTitle}</strong>
          </div>
        )}
        <div>
          <label htmlFor="reportCategory" className={labelCls}>
            Issue type
          </label>
          <select
            id="reportCategory"
            name="issueCategory"
            defaultValue={assessmentId ? "question_error" : "incorrect_material"}
            className={inputCls}
          >
            <option value="incorrect_material">Incorrect information in material</option>
            <option value="question_error">Quiz question or option issue</option>
            <option value="broken_link">Broken file or external link</option>
            <option value="outdated_content">Outdated syllabus or content</option>
            <option value="other">Other content quality concern</option>
          </select>
        </div>
        <div>
          <label htmlFor="reportDesc" className={labelCls}>
            Describe the inaccuracy (min 10 characters)
          </label>
          <textarea
            id="reportDesc"
            name="description"
            required
            minLength={10}
            maxLength={2000}
            rows={4}
            placeholder="Explain what is incorrect and what section/page is affected..."
            className={inputCls}
          />
        </div>
        <p className="text-[11px] text-slate-500">
          Reports are queued for technical/content quality review outside the student workflow.
        </p>
        <ModalActions>
          <button type="button" className={btnSecondary} onClick={closeModal}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={busy}>
            <Icon name="flag" size={14} />
            {busy ? "Submitting..." : "Submit report"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function LessonView({
  courseId,
  lessonId,
}: {
  courseId: string;
  lessonId: string;
}) {
  const { state, closeModal, openModal, toggleProgress, toggleBookmark } =
    useWorkspace();
  const subject = courseById(state, courseId);
  const lesson = subject?.lms_lessons?.find((item) => item.id === lessonId);
  if (!subject || !lesson || !canAccessSubject(state, courseId)) return null;
  const completed = state.progress.some(
    (item) => item.lesson_id === lessonId && item.completed,
  );
  const isOwner = canManageSubject(state, courseId);

  return (
    <Modal title={lesson.title} onClose={closeModal} wide>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pb-4 mb-5 border-b border-slate-100">
        <span className="font-semibold text-emerald-800">{subject.title}</span>
        <span className="tabular-nums">
          Lesson {lesson.position} · v{lesson.version || 1} · {lesson.duration_minutes || 0} min
        </span>
      </div>
      <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
        {lesson.content || "No lesson notes added yet."}
      </div>
      <ModalActions>
        {isOwner && (
          <button
            type="button"
            className={btnSecondary}
            onClick={() =>
              openModal({ type: "lesson", courseId, lessonId: lesson.id })
            }
          >
            <Icon name="edit" size={14} /> Edit lesson
          </button>
        )}
        <button
          type="button"
          className={btnSecondary}
          onClick={() =>
            openModal({
              type: "content-report",
              courseId,
              lessonId: lesson.id,
              targetTitle: lesson.title,
            })
          }
        >
          <Icon name="flag" size={14} /> Report issue
        </button>
        <button
          type="button"
          className={btnSecondary}
          onClick={() => void toggleBookmark("lesson", lesson.id)}
        >
          <Icon name="bookmarks" size={14} />
          {isBookmarked(state, "lesson", lessonId)
            ? "Bookmarked"
            : "Save bookmark"}
        </button>
        <button
          type="button"
          className={btnPrimary}
          onClick={() => void toggleProgress(courseId, lessonId)}
        >
          <Icon name="check" size={14} />
          {completed ? "Mark incomplete" : "Mark complete"}
        </button>
      </ModalActions>
    </Modal>
  );
}

function MaterialPreview({ materialId }: { materialId: string }) {
  const { state, closeModal } = useWorkspace();
  const material = state.materials.find((item) => item.id === materialId);
  const accessible = Boolean(
    material && canAccessSubject(state, material.course_id),
  );
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    setError(null);
    if (material && accessible) {
      void signedMaterialUrl(material)
        .then((value) => {
          if (active) {
            setUrl(value);
            if (!value) setError("This material has no downloadable file.");
          }
        })
        .catch((reason) => {
          if (active) {
            setError(
              reason instanceof Error
                ? reason.message
                : "Material preview could not be loaded.",
            );
          }
        });
    }
    return () => {
      active = false;
    };
  }, [material, accessible]);

  if (!material || !accessible) return null;

  return (
    <Modal title={material.title} onClose={closeModal} wide>
      {error ? (
        material.content_text || material.description ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <Icon name="flag" size={15} className="text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>File preview unavailable:</strong> {error}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[50vh] overflow-y-auto">
              {material.content_text || material.description}
            </div>
          </div>
        ) : (
          <EmptyState iconName="close" title="Preview unavailable" text={error} />
        )
      ) : url ? (
        material.material_type === "image" ? (
          <img
            src={url}
            alt={material.title}
            className="block max-w-full max-h-[60vh] mx-auto rounded-xl border border-slate-200"
          />
        ) : material.material_type === "pdf" ? (
          <iframe
            src={url}
            title={material.title}
            className="w-full h-[60vh] rounded-xl border border-slate-200"
          />
        ) : (
          <EmptyState
            iconName={material.external_url ? "link" : "file"}
            title={material.title}
            text={
              material.description ||
              "Open or download this resource in a new tab."
            }
            action={
              <a
                className={btnPrimary}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="external" size={14} /> Open resource
              </a>
            }
          />
        )
      ) : (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-emerald-800 animate-spin" />
        </div>
      )}

      <ModalActions>
        <button type="button" className={btnSecondary} onClick={closeModal}>
          Close
        </button>
        {url && (
          <a
            className={btnPrimary}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="download" size={14} /> Open / Download
          </a>
        )}
      </ModalActions>
    </Modal>
  );
}

function EventView({ eventId }: { eventId: string }) {
  const { state, closeModal, deleteEvent } = useWorkspace();
  const event = state.events.find((item) => item.id === eventId);
  if (!event || (event.course_id && !canAccessSubject(state, event.course_id))) {
    return null;
  }
  const canDelete =
    event.created_by === state.user?.id || event.user_id === state.user?.id;

  return (
    <Modal title={event.title} onClose={closeModal}>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 mb-4 flex items-center gap-2">
        <Icon name="calendar" size={16} className="text-emerald-800" />
        <span className="tabular-nums">
          {formatDateTime(event.starts_at)}
          {event.ends_at ? ` – ${formatDateTime(event.ends_at)}` : ""}
        </span>
      </div>
      <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
        {event.description || "No additional details."}
      </p>
      {event.course_id && (
        <p className="mt-4 text-xs text-slate-500">
          Subject: {courseById(state, event.course_id)?.title || ""}
        </p>
      )}
      <ModalActions>
        {canDelete && (
          <button
            type="button"
            className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
            onClick={() => void deleteEvent(event.id)}
          >
            Delete event
          </button>
        )}
        <button type="button" className={btnSecondary} onClick={closeModal}>
          Close
        </button>
      </ModalActions>
    </Modal>
  );
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = true,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const { closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    await onConfirm();
    setBusy(false);
    closeModal();
  };

  return (
    <Modal title={title} onClose={closeModal}>
      <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
      <ModalActions>
        <button type="button" className={btnSecondary} onClick={closeModal}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleConfirm}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-60 ${
            danger
              ? "bg-red-600 hover:bg-red-700"
              : "bg-emerald-900 hover:bg-emerald-800"
          }`}
        >
          {busy ? "Processing..." : confirmLabel}
        </button>
      </ModalActions>
    </Modal>
  );
}

export function ModalRouter() {
  const { modal } = useWorkspace();
  if (!modal) return null;

  switch (modal.type) {
    case "subject-record":
      return <SubjectRecordForm id={modal.id} />;
    case "catalog":
      return <CatalogModal />;
    case "topic":
      return <TopicForm courseId={modal.courseId} />;
    case "lesson":
      return <LessonForm courseId={modal.courseId} lessonId={modal.lessonId} />;
    case "material":
      return <MaterialForm defaultCourseId={modal.courseId} />;
    case "activity":
      return (
        <ActivityForm id={modal.id} defaultCourseId={modal.courseId} />
      );
    case "announcement":
      return <AnnouncementForm defaultCourseId={modal.courseId} />;
    case "event":
      return <EventForm />;
    case "submission":
      return <SubmissionForm activityId={modal.activityId} />;
    case "quiz":
      return <QuizModal assessmentId={modal.assessmentId} />;
    case "certificate":
      return <CertificateModal courseId={modal.courseId} />;
    case "content-report":
      return (
        <ContentReportModal
          courseId={modal.courseId}
          materialId={modal.materialId}
          lessonId={modal.lessonId}
          assessmentId={modal.assessmentId}
          targetTitle={modal.targetTitle}
        />
      );
    case "lesson-view":
      return <LessonView courseId={modal.courseId} lessonId={modal.lessonId} />;
    case "material-preview":
      return <MaterialPreview materialId={modal.materialId} />;
    case "event-view":
      return <EventView eventId={modal.eventId} />;
    case "confirm":
      return (
        <ConfirmDialog
          title={modal.title}
          message={modal.message}
          confirmLabel={modal.confirmLabel}
          danger={modal.danger}
          onConfirm={modal.onConfirm}
        />
      );
    default:
      return null;
  }
}
