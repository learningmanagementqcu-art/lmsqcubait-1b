import { useEffect, useMemo, useState, type FormEvent } from "react";
import { currentUserName, useWorkspace } from "../../app/WorkspaceContext";
import { activityById, activitySubmissions, canAccessCourse, canManage, courseById, isBookmarked, submissionFor, subjectById } from "../../domain/lms";
import { formatDateTime, localDateTimeValue } from "../../lib/format";
import { signedMaterialUrl } from "../../services/materials";
import { Icon } from "../../components/Icon";
import { EmptyState } from "../../components/UI";
import { Modal, ModalActions } from "../../components/Modal";
import type { Course, Role } from "../../domain/types";

const years = ["", "First Year", "Second Year", "Third Year", "Fourth Year", "Fifth Year"];
const semesters = ["", "First Semester", "Second Semester", "Summer"];
const materialTypes = ["pdf", "document", "presentation", "image", "text", "module", "activity", "reference", "link", "other"];

function text(data: FormData, key: string): string { return String(data.get(key) || ""); }
function checked(data: FormData, key: string): boolean { return data.get(key) === "on"; }

function CourseOptions({ manageable = false, includeAll = false }: { manageable?: boolean; includeAll?: boolean }) {
  const { state } = useWorkspace();
  const courses = manageable ? state.courses.filter((course) => canManage(state, course.id)) : state.courses.filter((course) => state.enrollments.some((item) => item.course_id === course.id) || canManage(state, course.id));
  return <>{includeAll && <option value="">All courses</option>}{courses.map((course) => <option value={course.id} key={course.id}>{course.title}</option>)}</>;
}

function SubjectOptions({ courseId }: { courseId: string }) {
  const { state } = useWorkspace();
  return <><option value="">No subject</option>{state.subjects.filter((subject) => !courseId || subject.course_id === courseId).map((subject) => <option value={subject.id} key={subject.id}>{subject.title}</option>)}</>;
}

function AuthForm({ notice }: { notice?: string }) {
  const { state, closeModal, openAuth, signIn, signUp } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const signup = state.authMode === "signup";
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    if (signup) { const result = await signUp(text(data, "email").trim(), text(data, "password")); if (result === "signed-in") closeModal(); }
    else if (await signIn(text(data, "email").trim(), text(data, "password"))) closeModal();
    setBusy(false);
  };
  return <Modal title={signup ? "Create your LearnSpace account" : "Sign in to LearnSpace"} onClose={closeModal}>
    {notice && <div className="notice"><Icon name="check" size={17} /><span>{notice}</span></div>}
    <p className="muted" style={{ marginBottom: 20 }}>{signup ? "Create a student account to access your courses, materials, activities, and progress." : "Use your account to continue to your personal learning workspace."}</p>
    <form onSubmit={submit}><div className="field"><label htmlFor="authEmail">Email address</label><input id="authEmail" name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></div><div className="field"><label htmlFor="authPassword">Password</label><input id="authPassword" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={6} placeholder="At least 6 characters" /></div><button className="btn block" type="submit" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Sign in"} <Icon name="arrow" size={16} /></button></form>
    <div className="auth-switch">{signup ? "Already have an account?" : "New to LearnSpace?"} <button className="link-button" type="button" onClick={() => openAuth(signup ? "signin" : "signup")}>{signup ? "Sign in" : "Create account"}</button></div><div className="auth-footer">Your account is securely managed by Supabase Auth.</div>
  </Modal>;
}

function CourseForm({ id }: { id?: string }) {
  const { state, saveCourse, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const course = id ? state.courses.find((item) => item.id === id) : undefined;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    const ok = await saveCourse({ id, title: text(data, "title"), description: text(data, "description"), category: text(data, "category"), level: text(data, "level"), university: text(data, "university"), department: text(data, "department"), program: text(data, "program"), year_level: text(data, "year_level"), semester: text(data, "semester"), is_published: checked(data, "is_published"), join_code: text(data, "join_code") });
    setBusy(false); if (!ok) event.currentTarget?.focus();
  };
  return <Modal title={id ? "Edit course" : "Create a course"} onClose={closeModal} wide><form onSubmit={submit}><div className="form-grid">
    <div className="field full"><label htmlFor="courseTitle">Course title</label><input id="courseTitle" name="title" required maxLength={120} defaultValue={course?.title || ""} placeholder="e.g. Introduction to Information Technology" /></div>
    <div className="field full"><label htmlFor="fieldDescription">Description</label><textarea id="fieldDescription" name="description" placeholder="What will students learn?" defaultValue={course?.description || ""} /></div>
    <div className="field"><label htmlFor="courseCategory">Category</label><input id="courseCategory" name="category" defaultValue={course?.category || "General"} placeholder="Technology" /></div>
    <div className="field"><label htmlFor="courseLevel">Level</label><select id="courseLevel" name="level" defaultValue={course?.level || "Beginner"}>{["Beginner", "Intermediate", "Advanced", "All levels"].map((level) => <option key={level}>{level}</option>)}</select></div>
    <div className="field full"><label htmlFor="courseUniversity">University</label><input id="courseUniversity" name="university" defaultValue={course?.university || "Quezon City University"} /></div>
    <div className="field full"><label htmlFor="courseJoinCode">Join code</label><input id="courseJoinCode" name="join_code" defaultValue={course?.join_code || ""} minLength={8} maxLength={16} pattern="[A-Za-z0-9]{8,16}" autoComplete="off" placeholder="Automatic if left blank" style={{ textTransform: "uppercase" }} /><small>Share this code only with your students.</small></div>
    <div className="field"><label htmlFor="courseDepartment">College / department</label><input id="courseDepartment" name="department" defaultValue={course?.department || ""} placeholder="College of Engineering" /></div>
    <div className="field"><label htmlFor="courseProgram">Program / course</label><input id="courseProgram" name="program" defaultValue={course?.program || ""} placeholder="BS Information Technology" /></div>
    <div className="field"><label htmlFor="yearLevel">Year level</label><select id="yearLevel" name="year_level" defaultValue={course?.year_level || ""}>{years.map((value) => <option value={value} key={value}>{value || "All year levels"}</option>)}</select></div>
    <div className="field"><label htmlFor="semester">Semester</label><select id="semester" name="semester" defaultValue={course?.semester || ""}>{semesters.map((value) => <option value={value} key={value}>{value || "All semesters"}</option>)}</select></div>
  </div><label className="checkbox-row"><input type="checkbox" name="is_published" defaultChecked={course?.is_published !== false} /> Allow students to join with the course code</label><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : id ? "Save changes" : "Create course"}</button></ModalActions></form></Modal>;
}

function SubjectForm({ courseId }: { courseId?: string }) {
  const { saveSubject, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveSubject({ course_id: text(data, "course_id"), title: text(data, "title"), code: text(data, "code"), description: text(data, "description"), year_level: text(data, "year_level"), semester: text(data, "semester") }); setBusy(false);
  };
  return <Modal title="Add subject" onClose={closeModal}><form onSubmit={submit}><div className="field"><label htmlFor="courseId">Course</label><select id="courseId" name="course_id" required defaultValue={courseId || ""}><CourseOptions /></select></div><div className="form-grid"><div className="field"><label htmlFor="subjectTitle">Subject title</label><input id="subjectTitle" name="title" required placeholder="e.g. Database Management" /></div><div className="field"><label htmlFor="subjectCode">Subject code</label><input id="subjectCode" name="code" placeholder="e.g. IT 302" /></div></div><div className="field"><label htmlFor="fieldDescription">Description</label><textarea id="fieldDescription" name="description" placeholder="Topics, learning objectives, or notes" /></div><div className="form-grid"><div className="field"><label htmlFor="yearLevel">Year level</label><select id="yearLevel" name="year_level">{years.map((value) => <option value={value} key={value}>{value || "Not specified"}</option>)}</select></div><div className="field"><label htmlFor="semester">Semester</label><select id="semester" name="semester">{semesters.map((value) => <option value={value} key={value}>{value || "Not specified"}</option>)}</select></div></div><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Add subject"}</button></ModalActions></form></Modal>;
}

function LessonForm({ courseId }: { courseId: string }) {
  const { state, saveLesson, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const count = state.courses.find((course) => course.id === courseId)?.lms_lessons?.length || 0;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveLesson(courseId, { title: text(data, "title"), content: text(data, "content"), position: Number(data.get("position")) || count + 1, duration_minutes: Number(data.get("duration_minutes")) || 0 }); setBusy(false);
  };
  return <Modal title="Add lesson" onClose={closeModal}><form onSubmit={submit}><div className="field"><label htmlFor="lessonTitle">Lesson title</label><input id="lessonTitle" name="title" required placeholder="Lesson title" /></div><div className="field"><label htmlFor="lessonContent">Lesson content</label><textarea id="lessonContent" name="content" required placeholder="Write lesson notes, instructions, or learning material" /></div><div className="form-grid"><div className="field"><label htmlFor="lessonPosition">Position</label><input id="lessonPosition" name="position" type="number" min="1" defaultValue={count + 1} required /></div><div className="field"><label htmlFor="lessonDuration">Duration (minutes)</label><input id="lessonDuration" name="duration_minutes" type="number" min="0" defaultValue={15} /></div></div><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save lesson"}</button></ModalActions></form></Modal>;
}

function MaterialForm() {
  const { state, saveMaterial, closeModal } = useWorkspace();
  const [courseId, setCourseId] = useState(state.courses.find((course) => state.enrollments.some((item) => item.course_id === course.id) || canManage(state, course.id))?.id || "");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveMaterial({ course_id: text(data, "course_id"), subject_id: text(data, "subject_id"), title: text(data, "title"), description: text(data, "description"), material_type: text(data, "material_type"), external_url: text(data, "external_url"), is_personal: checked(data, "is_personal"), file: data.get("file") instanceof File ? data.get("file") as File : null }); setBusy(false);
  };
  return <Modal title="Upload learning material" onClose={closeModal} wide><form onSubmit={submit}><div className="form-grid"><div className="field"><label htmlFor="courseId">Course</label><select id="courseId" name="course_id" required value={courseId} onChange={(event) => setCourseId(event.target.value)}><CourseOptions /></select></div><div className="field"><label htmlFor="subjectId">Subject (optional)</label><select id="subjectId" name="subject_id"><SubjectOptions courseId={courseId} /></select></div></div><div className="field"><label htmlFor="fieldTitle">Title</label><input id="fieldTitle" name="title" required placeholder="Material title" /></div><div className="field"><label htmlFor="fieldDescription">Description</label><textarea id="fieldDescription" name="description" placeholder="What is this resource about?" /></div><div className="form-grid"><div className="field"><label htmlFor="materialType">Material type</label><select id="materialType" name="material_type">{materialTypes.map((type) => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</select></div><div className="field"><label htmlFor="materialUrl">External URL (optional)</label><input id="materialUrl" name="external_url" type="url" placeholder="https://…" /></div></div><div className="field"><label htmlFor="materialFile">File (optional)</label><input id="materialFile" name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif" /><small>Maximum 20 MB. Files are stored privately in Supabase Storage.</small></div><label className="checkbox-row"><input type="checkbox" name="is_personal" defaultChecked /> Keep as a personal resource</label><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}><Icon name="upload" size={15} /> {busy ? "Uploading…" : "Upload material"}</button></ModalActions></form></Modal>;
}

function ActivityForm() {
  const { state, saveActivity, closeModal } = useWorkspace();
  const [courseId, setCourseId] = useState(state.courses.find((course) => canManage(state, course.id))?.id || "");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveActivity({ course_id: text(data, "course_id"), subject_id: text(data, "subject_id"), title: text(data, "title"), description: text(data, "description"), due_at: text(data, "due_at"), max_points: Number(data.get("max_points")) }); setBusy(false);
  };
  return <Modal title="Create activity" onClose={closeModal}><form onSubmit={submit}><div className="form-grid"><div className="field"><label htmlFor="courseId">Course</label><select id="courseId" name="course_id" required value={courseId} onChange={(event) => setCourseId(event.target.value)}><CourseOptions manageable /></select></div><div className="field"><label htmlFor="subjectId">Subject (optional)</label><select id="subjectId" name="subject_id"><SubjectOptions courseId={courseId} /></select></div></div><div className="field"><label htmlFor="fieldTitle">Title</label><input id="fieldTitle" name="title" required placeholder="Activity or assignment title" /></div><div className="field"><label htmlFor="activityInstructions">Instructions</label><textarea id="activityInstructions" name="description" required placeholder="Instructions and requirements" /></div><div className="form-grid"><div className="field"><label htmlFor="activityDeadline">Deadline</label><input id="activityDeadline" name="due_at" type="datetime-local" required /></div><div className="field"><label htmlFor="activityMaxPoints">Maximum score</label><input id="activityMaxPoints" name="max_points" type="number" min="1" defaultValue={100} required /></div></div><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Create activity"}</button></ModalActions></form></Modal>;
}

function AnnouncementForm() {
  const { state, saveAnnouncement, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveAnnouncement({ course_id: text(data, "course_id"), title: text(data, "title"), content: text(data, "content") }); setBusy(false);
  };
  return <Modal title="Post announcement" onClose={closeModal}><form onSubmit={submit}><div className="field"><label htmlFor="courseId">Course</label><select id="courseId" name="course_id" required><CourseOptions manageable /></select></div><div className="field"><label htmlFor="fieldTitle">Title</label><input id="fieldTitle" name="title" required placeholder="Announcement title" /></div><div className="field"><label htmlFor="announcementMessage">Message</label><textarea id="announcementMessage" name="content" required placeholder="Write the course update" /></div><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Posting…" : "Post announcement"}</button></ModalActions></form></Modal>;
}

function EventForm() {
  const { state, saveEvent, closeModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveEvent({ title: text(data, "title"), description: text(data, "description"), starts_at: text(data, "starts_at"), ends_at: text(data, "ends_at"), course_id: text(data, "course_id") }); setBusy(false);
  };
  return <Modal title="Add calendar event" onClose={closeModal}><form onSubmit={submit}><div className="field"><label htmlFor="fieldTitle">Title</label><input id="fieldTitle" name="title" required placeholder="Exam, reminder, or academic event" /></div><div className="field"><label htmlFor="fieldDescription">Description</label><textarea id="fieldDescription" name="description" placeholder="Event details" /></div><div className="form-grid"><div className="field"><label htmlFor="eventStartsAt">Starts at</label><input id="eventStartsAt" name="starts_at" type="datetime-local" defaultValue={localDateTimeValue()} required /></div><div className="field"><label htmlFor="eventEndsAt">Ends at (optional)</label><input id="eventEndsAt" name="ends_at" type="datetime-local" /></div></div><div className="field"><label htmlFor="eventCourse">Course (optional)</label><select id="eventCourse" name="course_id"><option value="">Personal event</option><CourseOptions manageable /></select></div><ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Add event"}</button></ModalActions></form></Modal>;
}

function SubmissionForm({ activityId }: { activityId: string }) {
  const { state, saveSubmission, closeModal, openModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const activity = activityById(state, activityId);
  if (!activity || !canAccessCourse(state, activity.course_id)) return null;
  if (canManage(state, activity.course_id)) return <ReviewActivity activityId={activityId} />;
  const submission = submissionFor(state, activityId);
  const details = <><div className="notice"><Icon name="clock" size={17} /><span><strong>{activity.title}</strong><br />Due {formatDateTime(activity.due_at)}</span></div><p className="muted" style={{ whiteSpace: "pre-wrap", lineHeight: 1.7, marginBottom: 20 }}>{activity.description || ""}</p></>;
  if (submission && submission.grade != null) return <Modal title="Your graded submission" onClose={closeModal}>{details}<div className="card card-pad"><div className="row between"><span className="badge">Graded</span><span className="muted" style={{ fontSize: 11 }}>{formatDateTime(submission.graded_at || submission.submitted_at)}</span></div><p style={{ marginTop: 16, whiteSpace: "pre-wrap" }}>{submission.content || "No text submission."}</p><div className="notice" style={{ marginTop: 18, marginBottom: 0 }}><Icon name="award" size={17} /><span>Grade: <strong>{submission.grade} / {activity.max_points || 100}</strong>{submission.feedback && <><br />{submission.feedback}</>}</span></div></div><ModalActions><button className="btn secondary" onClick={closeModal}>Close</button></ModalActions></Modal>;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveSubmission(activityId, text(data, "content")); setBusy(false);
  };
  return <Modal title={submission ? "Update your submission" : "Submit activity"} onClose={closeModal}>{details}<form onSubmit={submit}><div className="field"><label htmlFor="submissionContent">Your answer / submission notes</label><textarea id="submissionContent" name="content" required placeholder="Write your response or describe your submission" defaultValue={submission?.content || ""} /></div>{submission && <p className="muted" style={{ fontSize: 11 }}>You can update this response until it is graded.</p>}<ModalActions><button type="button" className="btn secondary" onClick={closeModal}>Cancel</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : submission ? "Update submission" : "Submit activity"}</button></ModalActions></form></Modal>;
}

function studentName(state: ReturnType<typeof useWorkspace>["state"], studentId: string): string {
  if (studentId === state.user?.id) return currentUserName(state);
  return state.profiles.find((profile) => profile.id === studentId)?.full_name || `Student ${studentId.slice(0, 8)}`;
}

function ReviewActivity({ activityId }: { activityId: string }) {
  const { state, openModal, closeModal } = useWorkspace();
  const activity = activityById(state, activityId);
  if (!activity || !canManage(state, activity.course_id)) return null;
  const submissions = activitySubmissions(state, activityId).sort((a, b) => new Date(b.submitted_at || b.created_at || 0).getTime() - new Date(a.submitted_at || a.created_at || 0).getTime());
  return <Modal title={`Review: ${activity.title}`} onClose={closeModal} wide><div className="notice"><Icon name="clock" size={17} /><span><strong>{courseById(state, activity.course_id)?.title || "Course activity"}</strong><br />Due {formatDateTime(activity.due_at)} · Maximum {activity.max_points || 100} points</span></div><p className="muted" style={{ whiteSpace: "pre-wrap", lineHeight: 1.7, margin: "16px 0 20px" }}>{activity.description || ""}</p>{submissions.length ? submissions.map((submission) => <article className="card card-pad" style={{ marginBottom: 12 }} key={submission.id}><div className="row between"><div><strong>{studentName(state, submission.student_id)}</strong><p className="muted" style={{ fontSize: 11, marginTop: 3 }}>{submission.submitted_at ? formatDateTime(submission.submitted_at) : "Not submitted"}</p></div><span className={`badge ${submission.grade != null ? "" : "amber"}`}>{submission.grade != null ? "Graded" : submission.status}</span></div><p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7, marginTop: 14 }}>{submission.content || "No text submission."}</p>{(submission.grade != null || submission.feedback) && <div className="notice" style={{ marginTop: 14, marginBottom: 0 }}><Icon name="award" size={17} /><span>{submission.grade != null ? <>Grade: <strong>{submission.grade} / {activity.max_points || 100}</strong></> : "Feedback provided"}{submission.feedback && <><br />{submission.feedback}</>}</span></div>}<div className="modal-actions"><button className="btn small" onClick={() => openModal({ type: "grade", submissionId: submission.id })}><Icon name="edit" size={14} /> {submission.grade != null ? "Update grade" : "Grade submission"}</button></div></article>) : <EmptyState iconName="activities" title="No submissions yet" text="Student responses will appear here for review and grading." />}<ModalActions><button className="btn secondary" onClick={closeModal}>Close</button></ModalActions></Modal>;
}

function GradeForm({ submissionId }: { submissionId: string }) {
  const { state, saveGrade, openModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const submission = state.submissions.find((item) => item.id === submissionId);
  const activity = submission ? activityById(state, submission.activity_id) : null;
  if (!submission || !activity) return null;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    await saveGrade(submissionId, Number(data.get("grade")), text(data, "feedback")); setBusy(false);
  };
  return <Modal title={`Grade: ${activity.title}`} onClose={() => openModal({ type: "review", activityId: activity.id })}><p className="muted" style={{ marginBottom: 18 }}>{studentName(state, submission.student_id)}</p><form onSubmit={submit}><div className="field"><label htmlFor="gradeScore">Grade</label><input id="gradeScore" name="grade" type="number" min="0" max={activity.max_points || 100} step="0.01" defaultValue={submission.grade ?? ""} required placeholder={`Score out of ${activity.max_points || 100}`} /></div><div className="field"><label htmlFor="gradeFeedback">Feedback</label><textarea id="gradeFeedback" name="feedback" placeholder="Optional feedback for the student" defaultValue={submission.feedback || ""} /></div><ModalActions><button type="button" className="btn secondary" onClick={() => openModal({ type: "review", activityId: activity.id })}>Back</button><button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save grade"} <Icon name="check" size={15} /></button></ModalActions></form></Modal>;
}

function LessonView({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const { state, closeModal, toggleProgress, toggleBookmark } = useWorkspace();
  const course = courseById(state, courseId); const lesson = course?.lms_lessons?.find((item) => item.id === lessonId);
  if (!course || !lesson || !canAccessCourse(state, courseId)) return null;
  const completed = state.progress.some((item) => item.lesson_id === lessonId && item.completed);
  return <Modal title={lesson.title} onClose={closeModal} wide><div className="row between"><span className="badge">{course.title}</span><span className="muted" style={{ fontSize: 11 }}>Lesson {lesson.position} · {lesson.duration_minutes || 0} min</span></div><div className="article-content">{lesson.content || "No lesson content has been added yet."}</div><ModalActions><button className="btn secondary" onClick={() => void toggleBookmark("lesson", lesson.id)}><Icon name="bookmarks" size={15} /> {isBookmarked(state, "lesson", lessonId) ? "Saved" : "Save lesson"}</button><button className="btn" onClick={() => void toggleProgress(courseId, lessonId)}><Icon name="check" size={15} /> {completed ? "Mark incomplete" : "Mark complete"}</button></ModalActions></Modal>;
}

function MaterialPreview({ materialId }: { materialId: string }) {
  const { state, closeModal } = useWorkspace();
  const material = state.materials.find((item) => item.id === materialId);
  const accessible = Boolean(material && canAccessCourse(state, material.course_id));
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setUrl(null); setError(null);
    if (material && accessible) void signedMaterialUrl(material).then((value) => { if (active) { setUrl(value); if (!value) setError("This material has no downloadable file."); } }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Material preview could not be loaded."); });
    return () => { active = false; };
  }, [material, accessible]);
  if (!material || !accessible) return null;
  const body = error ? <EmptyState iconName="close" title="Preview unavailable" text={error} /> : url ? material.material_type === "image" ? <img src={url} alt={material.title} style={{ display: "block", maxWidth: "100%", maxHeight: "65vh", margin: "auto", borderRadius: 10 }} /> : material.material_type === "pdf" ? <iframe src={url} title={material.title} style={{ width: "100%", height: "65vh", border: 0, borderRadius: 10 }} /> : <EmptyState iconName={material.external_url ? "link" : "file"} title={material.title} text={material.description || "This file can be downloaded for offline use."} action={<a className="btn" href={url} target="_blank" rel="noopener"><Icon name="download" size={15} /> Open file</a>} /> : <div className="loading"><div className="spinner"></div></div>;
  return <Modal title={material.title} onClose={closeModal} wide>{body}<ModalActions><button className="btn secondary" onClick={closeModal}>Close</button>{url && <a className="btn" href={url} target="_blank" rel="noopener"><Icon name="download" size={15} /> Download / open</a>}</ModalActions></Modal>;
}

function EventView({ eventId }: { eventId: string }) {
  const { state, closeModal } = useWorkspace();
  const event = state.events.find((item) => item.id === eventId);
  if (!event || (event.course_id && !canAccessCourse(state, event.course_id))) return null;
  return <Modal title={event.title} onClose={closeModal}><div className="notice"><Icon name="calendar" size={17} /><span>{formatDateTime(event.starts_at)}{event.ends_at ? ` – ${formatDateTime(event.ends_at)}` : ""}</span></div><p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{event.description || "No additional details."}</p>{event.course_id && <p className="muted" style={{ marginTop: 16 }}>{courseById(state, event.course_id)?.title || ""}</p>}<ModalActions><button className="btn secondary" onClick={closeModal}>Close</button></ModalActions></Modal>;
}

export function ModalRouter() {
  const { modal } = useWorkspace();
  if (!modal) return null;
  switch (modal.type) {
    case "auth": return <AuthForm notice={modal.notice} />;
    case "course": return <CourseForm id={modal.id} />;
    case "subject": return <SubjectForm courseId={modal.courseId} />;
    case "lesson": return <LessonForm courseId={modal.courseId} />;
    case "material": return <MaterialForm />;
    case "activity": return <ActivityForm />;
    case "announcement": return <AnnouncementForm />;
    case "event": return <EventForm />;
    case "submission": return <SubmissionForm activityId={modal.activityId} />;
    case "review": return <ReviewActivity activityId={modal.activityId} />;
    case "grade": return <GradeForm submissionId={modal.submissionId} />;
    case "lesson-view": return <LessonView courseId={modal.courseId} lessonId={modal.lessonId} />;
    case "material-preview": return <MaterialPreview materialId={modal.materialId} />;
    case "event-view": return <EventView eventId={modal.eventId} />;
    default: return null;
  }
}
