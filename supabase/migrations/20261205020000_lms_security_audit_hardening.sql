-- EduVance Critical Security Audit Hardening Migration
-- Self-Paced Student-Only LMS (No Instructor / Teacher / Admin App Accounts)
-- NON-DESTRUCTIVE: Preserves all existing courses, lessons, enrollments, materials, activities, and profiles.
-- Run this migration in the Supabase SQL Editor (Dashboard -> SQL Editor).

begin;

-- ============================================================================
-- 1. STUDENT-ONLY ROLE LOCK & PROFILE PRIVACY (B. Authentication & E. Privacy)
-- ============================================================================

-- Remove any legacy cross-student profile exposure policy
drop policy if exists lms_profiles_select_course_students on public.lms_profiles;
drop policy if exists lms_profiles_select_own on public.lms_profiles;
drop policy if exists lms_profiles_insert_own on public.lms_profiles;
drop policy if exists lms_profiles_update_own on public.lms_profiles;
drop policy if exists lms_profiles_delete_own on public.lms_profiles;

-- Normalize any application-created profile functions so authenticated users
-- can NEVER act as admin or instructor inside the student application.
-- Direct Postgres / service_role sessions remain functional for out-of-band maintenance.
create or replace function public.lms_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(current_setting('role', true), '') = 'service_role';
$$;

create or replace function public.lms_protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce(current_setting('role', true), '');
begin
  -- Allow out-of-band service_role/postgres maintenance without bypassing student isolation
  if auth.uid() is null and v_role in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Never trust client-supplied role metadata or columns; always force 'student'
    if new.role is not null and new.role is distinct from 'student' then
      raise exception 'Role escalation is prohibited: accounts are student-only';
    end if;
    new.role := 'student';
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Profile identity cannot be changed';
  end if;

  if new.role is distinct from old.role and coalesce(new.role, '') <> 'student' then
    raise exception 'Role modification is prohibited in student-only mode';
  end if;

  new.role := 'student';
  return new;
end;
$function$;

drop trigger if exists trg_lms_profiles_protect_role on public.lms_profiles;
create trigger trg_lms_profiles_protect_role
  before insert or update on public.lms_profiles
  for each row execute function public.lms_protect_profile_role();

-- Ensure every signup trigger unconditionally sets role = 'student'
create or replace function public.lms_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_full_name text := nullif(btrim(coalesce(v_meta->>'full_name', '')), '');
  v_university text := nullif(btrim(coalesce(v_meta->>'university', '')), '');
  v_program text := nullif(btrim(coalesce(v_meta->>'program', '')), '');
  v_year_level text := nullif(btrim(coalesce(v_meta->>'year_level', '')), '');
  v_semester text := nullif(btrim(coalesce(v_meta->>'semester', '')), '');
begin
  insert into public.lms_profiles (
    id,
    email,
    role,
    full_name,
    university,
    program,
    year_level,
    semester
  )
  values (
    new.id,
    new.email,
    'student',
    v_full_name,
    coalesce(v_university, 'Quezon City University'),
    v_program,
    v_year_level,
    v_semester
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.lms_profiles.full_name, excluded.full_name),
        role = 'student';
  return new;
end;
$function$;

alter table public.lms_profiles
  add column if not exists email text,
  add column if not exists department text,
  add column if not exists last_active_at timestamptz;

-- Normalize any legacy non-student profiles safely so onboarding updates never fail
update public.lms_profiles
set role = 'student'
where role is distinct from 'student';

alter table public.lms_profiles enable row level security;
revoke all on table public.lms_profiles from anon, authenticated;
grant select on public.lms_profiles to authenticated;
grant insert (id, email, role, full_name, university, department, program, year_level, semester) on public.lms_profiles to authenticated;
grant update (full_name, university, department, program, year_level, semester, last_active_at) on public.lms_profiles to authenticated;

create policy lms_profiles_select_own on public.lms_profiles
  for select to authenticated
  using (id = auth.uid());

create policy lms_profiles_insert_own on public.lms_profiles
  for insert to authenticated
  with check (id = auth.uid() and coalesce(role, 'student') = 'student');

create policy lms_profiles_update_own on public.lms_profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = 'student');

-- ============================================================================
-- 2. COURSE, ENROLLMENT & LESSON ISOLATION (C. Course & Enrollment Security)
-- ============================================================================

-- Helper: true ONLY when auth.uid() owns this personal subject OR is enrolled
create or replace function public.lms_can_access_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.lms_is_admin()
    or exists (
      select 1
      from public.lms_courses c
      where c.id = p_course_id
        and c.instructor_id = auth.uid()
    )
    or public.lms_is_enrolled(p_course_id);
$$;

revoke all on function public.lms_can_access_course(uuid) from public;
grant execute on function public.lms_can_access_course(uuid) to authenticated;

-- Lock lms_courses: NEVER expose to anon; authenticated students ONLY see subjects they created or explicitly enrolled in.
revoke select on public.lms_courses from anon;

drop policy if exists "Published courses are viewable" on public.lms_courses;
drop policy if exists lms_courses_select_admin on public.lms_courses;
drop policy if exists lms_courses_select_private on public.lms_courses;
create policy lms_courses_select_private on public.lms_courses
  for select to authenticated
  using (
    public.lms_is_admin()
    or instructor_id = auth.uid()
    or public.lms_is_enrolled(lms_courses.id)
  );

-- Lock lms_lessons strictly to enrolled students or personal subject owners (no preview bypass)
drop policy if exists "Course lessons follow access rules" on public.lms_lessons;
drop policy if exists lms_lessons_select_authorized on public.lms_lessons;
create policy lms_lessons_select_authorized on public.lms_lessons
  for select to authenticated
  using (public.lms_can_access_course(course_id));

-- Lock enrollments: students only view/withdraw their own enrollments; inserts go through validated RPC
drop policy if exists "Enrollments follow student or instructor access" on public.lms_enrollments;
drop policy if exists "Students enroll themselves in published courses" on public.lms_enrollments;
drop policy if exists "Students withdraw own enrollment" on public.lms_enrollments;
drop policy if exists lms_enrollments_select_authorized on public.lms_enrollments;
drop policy if exists lms_enrollments_insert_admin on public.lms_enrollments;
drop policy if exists lms_enrollments_delete_authorized on public.lms_enrollments;

create policy lms_enrollments_select_own on public.lms_enrollments
  for select to authenticated
  using (student_id = auth.uid() or public.lms_is_admin());

create policy lms_enrollments_insert_service_only on public.lms_enrollments
  for insert to authenticated
  with check (public.lms_is_admin());

create policy lms_enrollments_delete_own on public.lms_enrollments
  for delete to authenticated
  using (student_id = auth.uid() or public.lms_is_admin());

-- Safe RPC: browse available preconfigured published catalog courses WITHOUT exposing lessons/materials/keys
create or replace function public.lms_list_available_courses()
returns table (
  id uuid,
  title text,
  description text,
  category text,
  level text,
  university text,
  department text,
  program text,
  year_level text,
  semester text,
  lesson_count bigint,
  already_enrolled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.title,
    c.description,
    c.category,
    c.level,
    c.university,
    c.department,
    c.program,
    c.year_level,
    c.semester,
    (select count(*) from public.lms_lessons l where l.course_id = c.id) as lesson_count,
    (
      c.instructor_id = auth.uid()
      or exists (
        select 1 from public.lms_enrollments e
        where e.course_id = c.id and e.student_id = auth.uid()
      )
    ) as already_enrolled
  from public.lms_courses c
  where auth.uid() is not null
    and c.is_published = true
    and c.instructor_id is distinct from auth.uid()
  order by c.created_at asc;
$$;

revoke all on function public.lms_list_available_courses() from public;
grant execute on function public.lms_list_available_courses() to authenticated;

-- Safe RPC: student self-enrolls in a published preconfigured course (no join-code needed)
create or replace function public.lms_enroll_in_course(p_course_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_course record;
begin
  if v_user_id is null then
    raise exception 'Authentication required before enrolling';
  end if;

  select c.id, c.title, c.is_published
    into v_course
  from public.lms_courses c
  where c.id = p_course_id;

  if v_course.id is null or not v_course.is_published then
    raise exception 'Course not found or not available for self-paced enrollment';
  end if;

  insert into public.lms_enrollments (course_id, student_id)
  values (v_course.id, v_user_id)
  on conflict (course_id, student_id) do nothing;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (v_user_id, v_course.id, 'enrolled_self_paced', 'course', v_course.id::text, jsonb_build_object('title', v_course.title));

  return v_course.id;
end;
$function$;

revoke all on function public.lms_enroll_in_course(uuid) from public;
grant execute on function public.lms_enroll_in_course(uuid) to authenticated;

-- ============================================================================
-- 3. LOCK VERIFIED PROGRESS & PREVENT SUBMISSION SCORE TAMPERING (D & E)
-- ============================================================================

-- Add verified tracking fields to lms_progress
alter table public.lms_progress
  add column if not exists verified boolean not null default false,
  add column if not exists verified_via text not null default 'self_study',
  add column if not exists updated_at timestamptz not null default now();

-- Backfill existing completion timestamps gracefully without altering existing rows' meaning
update public.lms_progress
set completed_at = coalesce(completed_at, now())
where completed = true and completed_at is null;

create or replace function public.lms_guard_progress_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce(current_setting('role', true), '');
  v_bypass text := coalesce(current_setting('eduvance.rpc_verified_progress', true), '');
begin
  if auth.uid() is null and v_role in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  -- Direct client table writes can NEVER forge verified completion flags
  if v_bypass <> 'on' then
    if tg_op = 'INSERT' then
      new.verified := false;
      new.verified_via := 'self_study';
    elsif tg_op = 'UPDATE' then
      if new.verified is distinct from old.verified or new.verified_via is distinct from old.verified_via then
        raise exception 'Verified lesson progress cannot be modified directly';
      end if;
    end if;
  end if;

  if new.student_id is distinct from auth.uid() and auth.uid() is not null then
    raise exception 'Cannot modify another student''s lesson progress';
  end if;

  new.updated_at := now();
  if new.completed = true and new.completed_at is null then
    new.completed_at := now();
  elsif new.completed = false then
    new.completed_at := null;
    new.verified := false;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_progress_guard_integrity on public.lms_progress;
create trigger trg_lms_progress_guard_integrity
  before insert or update on public.lms_progress
  for each row execute function public.lms_guard_progress_integrity();

-- Column-level restriction on lms_progress so clients cannot directly write verified flags
revoke insert, update on public.lms_progress from authenticated;
grant select, delete on public.lms_progress to authenticated;
grant insert (lesson_id, student_id, completed, completed_at) on public.lms_progress to authenticated;
grant update (completed, completed_at) on public.lms_progress to authenticated;

-- Verified RPC for toggling/completing lesson progress
create or replace function public.lms_set_lesson_progress(p_lesson_id uuid, p_completed boolean)
returns public.lms_progress
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_course_id uuid;
  v_row public.lms_progress;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select l.course_id into v_course_id
  from public.lms_lessons l
  where l.id = p_lesson_id;

  if v_course_id is null or not public.lms_can_access_course(v_course_id) then
    raise exception 'You are not authorized to update progress for this lesson';
  end if;

  perform set_config('eduvance.rpc_verified_progress', 'on', true);

  insert into public.lms_progress (student_id, lesson_id, completed, completed_at, verified, verified_via, updated_at)
  values (
    v_user_id,
    p_lesson_id,
    coalesce(p_completed, true),
    case when coalesce(p_completed, true) then now() else null end,
    coalesce(p_completed, true),
    'rpc_lesson_study',
    now()
  )
  on conflict (student_id, lesson_id) do update
    set completed = excluded.completed,
        completed_at = excluded.completed_at,
        verified = excluded.verified,
        verified_via = excluded.verified_via,
        updated_at = now()
  returning * into v_row;

  perform set_config('eduvance.rpc_verified_progress', 'off', true);

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (
    v_user_id,
    v_course_id,
    case when v_row.completed then 'verified_lesson_complete' else 'lesson_marked_incomplete' end,
    'lesson',
    p_lesson_id::text,
    jsonb_build_object('verified', v_row.verified)
  );

  return v_row;
end;
$function$;

revoke all on function public.lms_set_lesson_progress(uuid, boolean) from public;
grant execute on function public.lms_set_lesson_progress(uuid, boolean) to authenticated;

-- Harden lms_submissions: clients CANNOT set grade, graded_at, feedback, or status = 'graded' directly!
create or replace function public.lms_guard_submission_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_course_id uuid;
  v_role text := coalesce(current_setting('role', true), '');
  v_bypass text := coalesce(current_setting('eduvance.rpc_grading', true), '');
begin
  select a.course_id
    into v_course_id
  from public.lms_activities a
  where a.id = new.activity_id;

  if v_course_id is null then
    raise exception 'Referenced activity does not exist';
  end if;

  if auth.uid() is null and v_role in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if v_bypass <> 'on' then
    if tg_op = 'INSERT' then
      if new.grade is not null or new.graded_at is not null or new.feedback is not null or new.status = 'graded' then
        raise exception 'Quiz and assignment scores can only be assigned by automated backend grading';
      end if;
      new.status := 'submitted';
    elsif tg_op = 'UPDATE' then
      if new.grade is distinct from old.grade
        or new.graded_at is distinct from old.graded_at
        or new.feedback is distinct from old.feedback
        or (new.status = 'graded' and old.status is distinct from 'graded') then
        raise exception 'Verified scores and feedback cannot be modified by students';
      end if;
    end if;
  end if;

  if new.status in ('submitted', 'returned') and new.submitted_at is null then
    new.submitted_at = current_timestamp;
  end if;

  return new;
end;
$function$;

revoke update on public.lms_submissions from authenticated;
grant update (content, attachment_path, status, submitted_at) on public.lms_submissions to authenticated;

drop policy if exists lms_submissions_update_authorized on public.lms_submissions;
create policy lms_submissions_update_authorized on public.lms_submissions
  for update to authenticated
  using (
    student_id = auth.uid()
    and exists (
      select 1 from public.lms_activities a
      where a.id = activity_id
        and public.lms_can_access_course(a.course_id)
    )
  )
  with check (
    student_id = auth.uid()
    and status in ('draft', 'submitted', 'returned')
    and exists (
      select 1 from public.lms_activities a
      where a.id = activity_id
        and public.lms_can_access_course(a.course_id)
    )
  );

-- ============================================================================
-- 4. BACKEND ASSESSMENT ENGINE, PROTECTED ANSWER KEYS & CERTIFICATES (D)
-- ============================================================================

create table if not exists public.lms_assessments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  lesson_id uuid references public.lms_lessons(id) on delete set null,
  title text not null,
  description text not null default '',
  passing_score numeric(5, 2) not null default 70 check (passing_score >= 0 and passing_score <= 100),
  time_limit_minutes integer not null default 20 check (time_limit_minutes > 0),
  version integer not null default 1,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lms_assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.lms_assessments(id) on delete cascade,
  prompt text not null,
  question_type text not null default 'mcq' check (question_type in ('mcq', 'true_false')),
  options jsonb not null default '[]'::jsonb,
  points numeric(6, 2) not null default 1 check (points > 0),
  position integer not null default 1,
  version integer not null default 1,
  created_at timestamptz not null default now()
);

-- STRICTLY PROTECTED ANSWER KEYS TABLE:
-- ZERO SELECT privileges or policies for anon or authenticated!
create table if not exists public.lms_assessment_answer_keys (
  question_id uuid primary key references public.lms_assessment_questions(id) on delete cascade,
  correct_answer text not null,
  explanation text not null default '',
  updated_at timestamptz not null default now()
);

-- IMMUTABLE SERVER-VERIFIED ASSESSMENT ATTEMPT HISTORY
create table if not exists public.lms_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.lms_assessments(id) on delete cascade,
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  question_results jsonb not null default '[]'::jsonb,
  score numeric(12, 2) not null check (score >= 0),
  max_score numeric(12, 2) not null check (max_score > 0),
  percentage numeric(5, 2) not null check (percentage >= 0 and percentage <= 100),
  passed boolean not null,
  server_verified boolean not null default true,
  graded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists lms_assessment_attempts_student_idx
  on public.lms_assessment_attempts (student_id, assessment_id, created_at desc);

-- VERIFIED COMPLETION CERTIFICATES
create table if not exists public.lms_certificates (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  certificate_code text not null unique,
  student_name text not null,
  course_title text not null,
  verified_progress_pct numeric(5, 2) not null check (verified_progress_pct = 100),
  verified_assessment_pct numeric(5, 2) not null default 100,
  issued_at timestamptz not null default now()
);

create unique index if not exists lms_certificates_course_student_uidx
  on public.lms_certificates (course_id, student_id);

-- RLS setup for Assessment tables
alter table public.lms_assessments enable row level security;
alter table public.lms_assessment_questions enable row level security;
alter table public.lms_assessment_answer_keys enable row level security;
alter table public.lms_assessment_attempts enable row level security;
alter table public.lms_certificates enable row level security;

revoke all on table
  public.lms_assessments,
  public.lms_assessment_questions,
  public.lms_assessment_answer_keys,
  public.lms_assessment_attempts,
  public.lms_certificates
  from anon, authenticated, public;

-- Students can ONLY read assessments & questions (no answer keys!) for courses they own/enrolled in
grant select on public.lms_assessments to authenticated;
grant select on public.lms_assessment_questions to authenticated;
grant select on public.lms_assessment_attempts to authenticated;
grant select on public.lms_certificates to authenticated;

drop policy if exists lms_assessments_select_authorized on public.lms_assessments;
create policy lms_assessments_select_authorized on public.lms_assessments
  for select to authenticated
  using (is_published and public.lms_can_access_course(course_id));

drop policy if exists lms_assessment_questions_select_authorized on public.lms_assessment_questions;
create policy lms_assessment_questions_select_authorized on public.lms_assessment_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.lms_assessments a
      where a.id = assessment_id
        and a.is_published
        and public.lms_can_access_course(a.course_id)
    )
  );

-- Explicit deny policy for documentation clarity (on top of zero grants)
drop policy if exists lms_assessment_answer_keys_deny_all on public.lms_assessment_answer_keys;
create policy lms_assessment_answer_keys_deny_all on public.lms_assessment_answer_keys
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists lms_assessment_attempts_select_own on public.lms_assessment_attempts;
create policy lms_assessment_attempts_select_own on public.lms_assessment_attempts
  for select to authenticated
  using (student_id = auth.uid());

drop policy if exists lms_certificates_select_own on public.lms_certificates;
create policy lms_certificates_select_own on public.lms_certificates
  for select to authenticated
  using (student_id = auth.uid());

-- Append-only immutability trigger on attempts and certificates
create or replace function public.lms_immutable_verified_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null then
    raise exception 'Verified assessment attempts and certificates are immutable';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_attempts_immutable on public.lms_assessment_attempts;
create trigger trg_lms_attempts_immutable
  before update or delete on public.lms_assessment_attempts
  for each row execute function public.lms_immutable_verified_record();

drop trigger if exists trg_lms_certificates_immutable on public.lms_certificates;
create trigger trg_lms_certificates_immutable
  before update or delete on public.lms_certificates
  for each row execute function public.lms_immutable_verified_record();

-- Backend RPC: Score an assessment attempt strictly inside Postgres using secret answer keys
create or replace function public.lms_submit_assessment_attempt(
  p_assessment_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_assessment record;
  v_question record;
  v_submitted text;
  v_is_correct boolean;
  v_score numeric(12, 2) := 0;
  v_max_score numeric(12, 2) := 0;
  v_percentage numeric(5, 2) := 0;
  v_passed boolean := false;
  v_results jsonb := '[]'::jsonb;
  v_attempt_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select a.* into v_assessment
  from public.lms_assessments a
  where a.id = p_assessment_id and a.is_published = true;

  if v_assessment.id is null then
    raise exception 'Assessment not found or unavailable';
  end if;

  if not public.lms_can_access_course(v_assessment.course_id) then
    raise exception 'You must enroll in this subject before taking its assessment';
  end if;

  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then
    raise exception 'Answers must be submitted as a question-to-choice map';
  end if;

  for v_question in
    select q.id, q.prompt, q.points, q.position, k.correct_answer, k.explanation
    from public.lms_assessment_questions q
    join public.lms_assessment_answer_keys k on k.question_id = q.id
    where q.assessment_id = p_assessment_id
    order by q.position asc, q.created_at asc
  loop
    v_max_score := v_max_score + v_question.points;
    v_submitted := nullif(btrim(coalesce(p_answers ->> v_question.id::text, '')), '');
    v_is_correct := v_submitted is not null
      and lower(v_submitted) = lower(btrim(v_question.correct_answer));

    if v_is_correct then
      v_score := v_score + v_question.points;
    end if;

    -- Note: do NOT reveal raw correct_answer on failed/partial attempts to protect answer keys;
    -- return correctness boolean & study explanation only.
    v_results := v_results || jsonb_build_object(
      'question_id', v_question.id,
      'submitted', v_submitted,
      'is_correct', v_is_correct,
      'points_earned', case when v_is_correct then v_question.points else 0 end,
      'points_possible', v_question.points,
      'explanation', case when v_is_correct then v_question.explanation else 'Review the corresponding lesson notes and try again.' end
    );
  end loop;

  if v_max_score <= 0 then
    raise exception 'Assessment has no gradable questions configured';
  end if;

  v_percentage := round((v_score / v_max_score) * 100.0, 2);
  v_passed := v_percentage >= v_assessment.passing_score;

  insert into public.lms_assessment_attempts (
    assessment_id,
    course_id,
    student_id,
    answers,
    question_results,
    score,
    max_score,
    percentage,
    passed,
    server_verified,
    graded_at
  )
  values (
    p_assessment_id,
    v_assessment.course_id,
    v_user_id,
    p_answers,
    v_results,
    v_score,
    v_max_score,
    v_percentage,
    v_passed,
    true,
    now()
  )
  returning id into v_attempt_id;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (
    v_user_id,
    v_assessment.course_id,
    'submitted_assessment',
    'assessment',
    p_assessment_id::text,
    jsonb_build_object(
      'attempt_id', v_attempt_id,
      'score', v_score,
      'max_score', v_max_score,
      'percentage', v_percentage,
      'passed', v_passed
    )
  );

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'assessment_id', p_assessment_id,
    'course_id', v_assessment.course_id,
    'score', v_score,
    'max_score', v_max_score,
    'percentage', v_percentage,
    'passed', v_passed,
    'passing_score', v_assessment.passing_score,
    'server_verified', true,
    'question_results', v_results
  );
end;
$function$;

revoke all on function public.lms_submit_assessment_attempt(uuid, jsonb) from public;
grant execute on function public.lms_submit_assessment_attempt(uuid, jsonb) to authenticated;

-- Backend RPC: Verify 100% lessons + passing verified assessment scores before issuing Certificate
create or replace function public.lms_issue_verified_certificate(p_course_id uuid)
returns public.lms_certificates
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_existing public.lms_certificates;
  v_course record;
  v_profile record;
  v_total_lessons integer := 0;
  v_completed_lessons integer := 0;
  v_required_assessments integer := 0;
  v_passed_assessments integer := 0;
  v_best_avg numeric(5, 2) := 100;
  v_code text;
  v_cert public.lms_certificates;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.lms_can_access_course(p_course_id) then
    raise exception 'You are not enrolled in this subject';
  end if;

  select * into v_existing
  from public.lms_certificates
  where course_id = p_course_id and student_id = v_user_id;

  if v_existing.id is not null then
    return v_existing;
  end if;

  select c.id, c.title into v_course
  from public.lms_courses c
  where c.id = p_course_id;

  select p.full_name, p.email into v_profile
  from public.lms_profiles p
  where p.id = v_user_id;

  select count(*) into v_total_lessons
  from public.lms_lessons l
  where l.course_id = p_course_id;

  if v_total_lessons = 0 then
    raise exception 'At least one lesson must exist and be completed before a certificate can be issued';
  end if;

  select count(*) into v_completed_lessons
  from public.lms_lessons l
  join public.lms_progress pr
    on pr.lesson_id = l.id
   and pr.student_id = v_user_id
   and pr.completed = true
   and pr.verified = true
  where l.course_id = p_course_id;

  if v_completed_lessons < v_total_lessons then
    raise exception 'Complete all verified lessons (% of % done) before claiming a certificate', v_completed_lessons, v_total_lessons;
  end if;

  select count(*) into v_required_assessments
  from public.lms_assessments a
  where a.course_id = p_course_id and a.is_published = true;

  if v_required_assessments > 0 then
    select
      count(distinct a.id),
      coalesce(round(avg(best.best_pct), 2), 0)
    into v_passed_assessments, v_best_avg
    from public.lms_assessments a
    left join lateral (
      select max(att.percentage) as best_pct
      from public.lms_assessment_attempts att
      where att.assessment_id = a.id
        and att.student_id = v_user_id
        and att.passed = true
        and att.server_verified = true
    ) best on true
    where a.course_id = p_course_id
      and a.is_published = true
      and best.best_pct is not null;

    if v_passed_assessments < v_required_assessments then
      raise exception 'Pass all required assessments (% of % passed) to unlock your verified certificate', v_passed_assessments, v_required_assessments;
    end if;
  end if;

  v_code := 'EDV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  insert into public.lms_certificates (
    course_id,
    student_id,
    certificate_code,
    student_name,
    course_title,
    verified_progress_pct,
    verified_assessment_pct
  )
  values (
    p_course_id,
    v_user_id,
    v_code,
    coalesce(nullif(btrim(v_profile.full_name), ''), split_part(coalesce(v_profile.email, 'Student'), '@', 1), 'EduVance Student'),
    v_course.title,
    100,
    v_best_avg
  )
  returning * into v_cert;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (
    v_user_id,
    p_course_id,
    'issued_certificate',
    'certificate',
    v_cert.id::text,
    jsonb_build_object('certificate_code', v_cert.certificate_code)
  );

  return v_cert;
end;
$function$;

revoke all on function public.lms_issue_verified_certificate(uuid) from public;
grant execute on function public.lms_issue_verified_certificate(uuid) to authenticated;

-- ============================================================================
-- 5. DEDUPLICATED AUTOMATED NOTIFICATIONS & DEADLINE SYNC (F. Automation)
-- ============================================================================

alter table public.lms_notifications
  add column if not exists dedupe_key text;

create unique index if not exists lms_notifications_user_dedupe_uidx
  on public.lms_notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- Prevent clients from directly inserting spoofed notifications
drop policy if exists lms_notifications_insert_instructor on public.lms_notifications;
create policy lms_notifications_insert_service_only on public.lms_notifications
  for insert to authenticated
  with check (public.lms_is_admin());

-- Idempotent RPC to generate due reminders from verified upcoming/overdue activities
create or replace function public.lms_sync_due_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_act record;
  v_bucket text;
  v_title text;
  v_msg text;
  v_inserted integer := 0;
  v_rowcount integer := 0;
begin
  if v_user_id is null then
    return 0;
  end if;

  for v_act in
    select a.id, a.course_id, a.title, a.due_at, c.title as course_title
    from public.lms_activities a
    join public.lms_courses c on c.id = a.course_id
    where public.lms_can_access_course(a.course_id)
      and a.due_at >= now() - interval '7 days'
      and a.due_at <= now() + interval '72 hours'
      and not exists (
        select 1 from public.lms_submissions s
        where s.activity_id = a.id and s.student_id = v_user_id
      )
  loop
    if v_act.due_at < now() then
      v_bucket := 'overdue';
      v_title := 'Overdue deadline: ' || v_act.title;
      v_msg := coalesce(v_act.course_title, 'Subject') || ' · Due ' || to_char(v_act.due_at at time zone 'Asia/Manila', 'Mon DD, HH12:MI AM');
    elsif v_act.due_at <= now() + interval '24 hours' then
      v_bucket := 'due_24h';
      v_title := 'Due within 24 hours: ' || v_act.title;
      v_msg := coalesce(v_act.course_title, 'Subject') || ' · Due soon';
    else
      v_bucket := 'due_72h';
      v_title := 'Upcoming deadline: ' || v_act.title;
      v_msg := coalesce(v_act.course_title, 'Subject') || ' · Scheduled within 3 days';
    end if;

    insert into public.lms_notifications (
      user_id,
      course_id,
      created_by,
      title,
      message,
      type,
      is_read,
      dedupe_key
    )
    values (
      v_user_id,
      v_act.course_id,
      null,
      v_title,
      v_msg,
      'deadline_reminder',
      false,
      'activity:' || v_act.id::text || ':' || v_bucket
    )
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;

    get diagnostics v_rowcount = row_count;
    v_inserted := v_inserted + v_rowcount;
  end loop;

  return v_inserted;
end;
$function$;

revoke all on function public.lms_sync_due_reminders() from public;
grant execute on function public.lms_sync_due_reminders() to authenticated;

-- ============================================================================
-- 6. CONTENT VERSIONING & ISSUE REPORTING (G. Content Quality Control)
-- ============================================================================

alter table public.lms_materials
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

alter table public.lms_lessons
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.lms_material_versions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.lms_materials(id) on delete cascade,
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  version integer not null,
  title text not null,
  description text,
  external_url text,
  storage_path text,
  archived_at timestamptz not null default now()
);

alter table public.lms_material_versions enable row level security;
revoke all on table public.lms_material_versions from anon, authenticated;
grant select on public.lms_material_versions to authenticated;

drop policy if exists lms_material_versions_select_authorized on public.lms_material_versions;
create policy lms_material_versions_select_authorized on public.lms_material_versions
  for select to authenticated
  using (public.lms_can_access_course(course_id));

create or replace function public.lms_bump_material_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.title, new.description, new.external_url) is distinct from (old.title, old.description, old.external_url) then
    insert into public.lms_material_versions (
      material_id, course_id, version, title, description, external_url, storage_path
    )
    values (
      old.id, old.course_id, coalesce(old.version, 1), old.title, old.description, old.external_url, old.storage_path
    );
    new.version := coalesce(old.version, 1) + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_materials_version on public.lms_materials;
create trigger trg_lms_materials_version
  before update on public.lms_materials
  for each row execute function public.lms_bump_material_version();

create or replace function public.lms_bump_lesson_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.title, new.content) is distinct from (old.title, old.content) then
    new.version := coalesce(old.version, 1) + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_lessons_version on public.lms_lessons;
create trigger trg_lms_lessons_version
  before update on public.lms_lessons
  for each row execute function public.lms_bump_lesson_version();

-- Content Issue Reporting (students submit reports; resolution handled outside student app)
create table if not exists public.lms_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  material_id uuid references public.lms_materials(id) on delete set null,
  lesson_id uuid references public.lms_lessons(id) on delete set null,
  assessment_id uuid references public.lms_assessments(id) on delete set null,
  issue_category text not null check (issue_category in ('incorrect_material', 'broken_link', 'outdated_content', 'question_error', 'other')),
  description text not null check (length(btrim(description)) >= 10),
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved')),
  created_at timestamptz not null default now()
);

alter table public.lms_content_reports enable row level security;
revoke all on table public.lms_content_reports from anon, authenticated;
grant select on public.lms_content_reports to authenticated;
grant insert (reporter_id, course_id, material_id, lesson_id, assessment_id, issue_category, description) on public.lms_content_reports to authenticated;

drop policy if exists lms_content_reports_select_own on public.lms_content_reports;
create policy lms_content_reports_select_own on public.lms_content_reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.lms_is_admin());

drop policy if exists lms_content_reports_insert_own on public.lms_content_reports;
create policy lms_content_reports_insert_own on public.lms_content_reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and public.lms_can_access_course(course_id)
  );

-- ============================================================================
-- 7. STORAGE BUCKET & PATH HARDENING (E. Secure File Uploads & Downloads)
-- ============================================================================

-- Ensure bucket stays private and file limits enforced (guarded for SQL Editor non-owner roles)
do $storage_hardening$
begin
  update storage.buckets
  set public = false,
      file_size_limit = 20971520
  where id = 'lms-materials';

  drop policy if exists lms_materials_storage_insert_authenticated on storage.objects;
  create policy lms_materials_storage_insert_authenticated on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and name !~ '(\.\.|//|\\)'
      and array_length(storage.foldername(name), 1) = 3
      and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and (storage.foldername(name))[2] = auth.uid()::text
      and (storage.foldername(name))[3] = 'personal'
      and public.lms_can_access_course(public.lms_storage_course_id(name))
    );

  drop policy if exists lms_materials_storage_select_authenticated on storage.objects;
  create policy lms_materials_storage_select_authenticated on storage.objects
    for select to authenticated
    using (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and array_length(storage.foldername(name), 1) = 3
      and (
        (
          (storage.foldername(name))[3] = 'personal'
          and (storage.foldername(name))[2] = auth.uid()::text
          and public.lms_can_access_course(public.lms_storage_course_id(name))
        )
        or (
          (storage.foldername(name))[3] = 'official'
          and public.lms_can_access_course(public.lms_storage_course_id(name))
        )
      )
    );

  drop policy if exists lms_materials_storage_delete_authenticated on storage.objects;
  create policy lms_materials_storage_delete_authenticated on storage.objects
    for delete to authenticated
    using (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and array_length(storage.foldername(name), 1) = 3
      and (storage.foldername(name))[3] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text
    );
exception
  when insufficient_privilege then
    raise notice 'Skipped storage.objects policy updates (non-owner role). Configure Storage -> Policies in Supabase Dashboard if needed.';
end;
$storage_hardening$;

-- ============================================================================
-- 8. SEED NON-DESTRUCTIVE PRECONFIGURED ASSESSMENTS FOR EXISTING COURSES
-- ============================================================================
-- Preserves all existing 3 courses and attaches a verified self-paced checkpoint quiz
-- to any published course that currently has lessons but no assessments yet.

do $seed_assessments$
declare
  v_course record;
  v_assessment_id uuid;
  v_q1 uuid;
  v_q2 uuid;
  v_q3 uuid;
begin
  for v_course in
    select c.id, c.title
    from public.lms_courses c
    where c.is_published = true
      and exists (select 1 from public.lms_lessons l where l.course_id = c.id)
      and not exists (select 1 from public.lms_assessments a where a.course_id = c.id)
  loop
    insert into public.lms_assessments (course_id, title, description, passing_score, time_limit_minutes, is_published)
    values (
      v_course.id,
      v_course.title || ' — Mastery Checkpoint Quiz',
      'Automated self-paced readiness check verifying core concepts from the subject lessons.',
      70,
      15,
      true
    )
    returning id into v_assessment_id;

    insert into public.lms_assessment_questions (assessment_id, prompt, question_type, options, points, position)
    values (
      v_assessment_id,
      'Which statement best describes the primary learning objective of ' || v_course.title || '?',
      'mcq',
      jsonb_build_array(
        'Applying structured analytical principles and core foundational concepts in practice',
        'Memorizing unrelated terminology without context',
        'Skipping prerequisite modules before attempting deliverables',
        'Ignoring documentation and verification standards'
      ),
      1,
      1
    )
    returning id into v_q1;

    insert into public.lms_assessment_answer_keys (question_id, correct_answer, explanation)
    values (
      v_q1,
      'Applying structured analytical principles and core foundational concepts in practice',
      'Mastery requires applying structured principles covered across the module lessons.'
    );

    insert into public.lms_assessment_questions (assessment_id, prompt, question_type, options, points, position)
    values (
      v_assessment_id,
      'True or False: Verifying completed lessons and reviewing supporting study materials reinforces comprehension before final assessment.',
      'true_false',
      jsonb_build_array('True', 'False'),
      1,
      2
    )
    returning id into v_q2;

    insert into public.lms_assessment_answer_keys (question_id, correct_answer, explanation)
    values (
      v_q2,
      'True',
      'Structured review of lessons and materials builds verifiable understanding.'
    );

    insert into public.lms_assessment_questions (assessment_id, prompt, question_type, options, points, position)
    values (
      v_assessment_id,
      'What should you do when you spot an outdated diagram or discrepancy in a preconfigured study resource?',
      'mcq',
      jsonb_build_array(
        'Submit a Content Issue Report so maintainers can review and version the material cleanly',
        'Ignore the discrepancy and distribute unverified notes',
        'Alter official grades manually',
        'Disable access controls'
      ),
      1,
      3
    )
    returning id into v_q3;

    insert into public.lms_assessment_answer_keys (question_id, correct_answer, explanation)
    values (
      v_q3,
      'Submit a Content Issue Report so maintainers can review and version the material cleanly',
      'Content quality control tracks issue reports and maintains versioned official materials.'
    );
  end loop;
end;
$seed_assessments$;

notify pgrst, 'reload schema';
commit;
