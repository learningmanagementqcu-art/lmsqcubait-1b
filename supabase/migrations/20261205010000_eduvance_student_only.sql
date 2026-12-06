-- EduVance Student-Only LMS Migration
-- Allows students to create & manage their own Subjects (lms_courses), Lessons, Topics,
-- Materials, Assignments/Academics (lms_activities), Submissions & Scores, Study Notes,
-- and Calendar Events cleanly and securely.
-- Preserves all existing database tables and records without destructive deletion.
-- Run this migration in the Supabase SQL Editor (Dashboard -> SQL Editor).

begin;

-- ============================================================================
-- 1. Profiles (lms_profiles): email sync, timestamps, and strict student role
-- ============================================================================
alter table public.lms_profiles
  add column if not exists email text,
  add column if not exists last_active_at timestamptz;

update public.lms_profiles p
set email = u.email
from auth.users u
where p.id = u.id
  and (p.email is null or p.email is distinct from u.email);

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
        full_name = coalesce(public.lms_profiles.full_name, excluded.full_name);
  return new;
end;
$function$;

drop trigger if exists on_auth_user_created_lms_profile on auth.users;
create trigger on_auth_user_created_lms_profile
  after insert on auth.users
  for each row execute function public.lms_handle_new_user();

create or replace function public.lms_sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.lms_profiles
  set email = new.email
  where id = new.id;
  return new;
end;
$function$;

drop trigger if exists on_auth_user_updated_lms_email on auth.users;
create trigger on_auth_user_updated_lms_email
  after update of email on auth.users
  for each row execute function public.lms_sync_user_email();

create or replace function public.lms_protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.role := 'student';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed';
  end if;

  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'Profile role cannot be elevated';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_lms_profiles_guard_role on public.lms_profiles;
drop trigger if exists trg_lms_profiles_protect_role on public.lms_profiles;
create trigger trg_lms_profiles_protect_role
  before insert or update on public.lms_profiles
  for each row execute function public.lms_protect_profile_role();

drop policy if exists lms_profiles_select_course_students on public.lms_profiles;
drop policy if exists lms_profiles_select_own_or_admin on public.lms_profiles;
create policy lms_profiles_select_own_or_admin on public.lms_profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists lms_profiles_insert_own_or_admin on public.lms_profiles;
create policy lms_profiles_insert_own_or_admin on public.lms_profiles
  for insert to authenticated
  with check (id = auth.uid() and role = 'student');

drop policy if exists lms_profiles_update_own_or_admin on public.lms_profiles;
create policy lms_profiles_update_own_or_admin on public.lms_profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = 'student');

drop policy if exists lms_profiles_delete_admin on public.lms_profiles;

-- ============================================================================
-- 2. Subjects (lms_courses) & Auto-Enrollment (lms_enrollments)
-- ============================================================================
-- Prevent unauthenticated anon reads of student subjects
revoke select on public.lms_courses from anon;

drop trigger if exists trg_lms_courses_guard_create on public.lms_courses;

create or replace function public.lms_guard_course_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null and new.instructor_id is distinct from auth.uid() then
    raise exception 'You can only create subjects for your own workspace';
  end if;
  return new;
end;
$function$;

create trigger trg_lms_courses_guard_create
  before insert on public.lms_courses
  for each row execute function public.lms_guard_course_create();

-- Auto-enroll subject creator so enrollments stay consistent for progress & work tracking
create or replace function public.lms_auto_enroll_subject_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.instructor_id is not null then
    insert into public.lms_enrollments (course_id, student_id)
    values (new.id, new.instructor_id)
    on conflict (course_id, student_id) do nothing;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_courses_auto_enroll_owner on public.lms_courses;
create trigger trg_lms_courses_auto_enroll_owner
  after insert on public.lms_courses
  for each row execute function public.lms_auto_enroll_subject_owner();

-- Backfill enrollments for existing student-owned subjects
insert into public.lms_enrollments (course_id, student_id)
select c.id, c.instructor_id
from public.lms_courses c
join public.lms_profiles p on p.id = c.instructor_id
where p.role = 'student'
on conflict (course_id, student_id) do nothing;

drop policy if exists "Published courses are viewable" on public.lms_courses;
drop policy if exists lms_courses_select_admin on public.lms_courses;
drop policy if exists lms_courses_select_private on public.lms_courses;
create policy lms_courses_select_private on public.lms_courses
  for select to authenticated
  using (
    instructor_id = auth.uid()
    or public.lms_is_enrolled(lms_courses.id)
  );

drop policy if exists "Signed-in users can create courses as instructor" on public.lms_courses;
drop policy if exists lms_courses_insert_admin on public.lms_courses;
drop policy if exists lms_courses_insert_instructor on public.lms_courses;
drop policy if exists lms_courses_insert_student_owner on public.lms_courses;
create policy lms_courses_insert_student_owner on public.lms_courses
  for insert to authenticated
  with check (instructor_id = auth.uid());

drop policy if exists "Instructors update own courses" on public.lms_courses;
drop policy if exists lms_courses_update_admin on public.lms_courses;
drop policy if exists lms_courses_update_owner_or_admin on public.lms_courses;
drop policy if exists lms_courses_update_student_owner on public.lms_courses;
create policy lms_courses_update_student_owner on public.lms_courses
  for update to authenticated
  using (instructor_id = auth.uid())
  with check (instructor_id = auth.uid());

drop policy if exists "Instructors delete own courses" on public.lms_courses;
drop policy if exists lms_courses_delete_admin on public.lms_courses;
drop policy if exists lms_courses_delete_owner_or_admin on public.lms_courses;
drop policy if exists lms_courses_delete_student_owner on public.lms_courses;
create policy lms_courses_delete_student_owner on public.lms_courses
  for delete to authenticated
  using (instructor_id = auth.uid());

drop policy if exists "Enrollments follow student or instructor access" on public.lms_enrollments;
drop policy if exists lms_enrollments_select_authorized on public.lms_enrollments;
create policy lms_enrollments_select_authorized on public.lms_enrollments
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists "Students enroll themselves in published courses" on public.lms_enrollments;
drop policy if exists lms_enrollments_insert_admin on public.lms_enrollments;
drop policy if exists lms_enrollments_insert_own_subject on public.lms_enrollments;
create policy lms_enrollments_insert_own_subject on public.lms_enrollments
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and public.lms_is_course_instructor(course_id)
  );

drop policy if exists "Students withdraw own enrollment" on public.lms_enrollments;
drop policy if exists lms_enrollments_delete_authorized on public.lms_enrollments;
create policy lms_enrollments_delete_authorized on public.lms_enrollments
  for delete to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_course_instructor(course_id)
  );

-- ============================================================================
-- 3. Lessons (lms_lessons) & Topic Modules (lms_subjects)
-- ============================================================================
drop policy if exists "Course lessons follow access rules" on public.lms_lessons;
drop policy if exists lms_lessons_select_authorized on public.lms_lessons;
create policy lms_lessons_select_authorized on public.lms_lessons
  for select to authenticated
  using (
    public.lms_is_course_instructor(course_id)
    or public.lms_is_enrolled(course_id)
  );

drop policy if exists "Instructors add lessons to own courses" on public.lms_lessons;
drop policy if exists lms_lessons_insert_admin on public.lms_lessons;
drop policy if exists lms_lessons_insert_instructor on public.lms_lessons;
drop policy if exists lms_lessons_insert_student_owner on public.lms_lessons;
create policy lms_lessons_insert_student_owner on public.lms_lessons
  for insert to authenticated
  with check (public.lms_is_course_instructor(course_id));

drop policy if exists "Instructors update lessons in own courses" on public.lms_lessons;
drop policy if exists lms_lessons_update_admin on public.lms_lessons;
drop policy if exists lms_lessons_update_instructor on public.lms_lessons;
drop policy if exists lms_lessons_update_student_owner on public.lms_lessons;
create policy lms_lessons_update_student_owner on public.lms_lessons
  for update to authenticated
  using (public.lms_is_course_instructor(course_id))
  with check (public.lms_is_course_instructor(course_id));

drop policy if exists "Instructors delete lessons in own courses" on public.lms_lessons;
drop policy if exists lms_lessons_delete_admin on public.lms_lessons;
drop policy if exists lms_lessons_delete_instructor on public.lms_lessons;
drop policy if exists lms_lessons_delete_student_owner on public.lms_lessons;
create policy lms_lessons_delete_student_owner on public.lms_lessons
  for delete to authenticated
  using (public.lms_is_course_instructor(course_id));

-- Topic modules inside subjects: allow subject owners AND enrolled students (personal modules)
drop policy if exists lms_subjects_select_course_members on public.lms_subjects;
drop policy if exists lms_subjects_select_authorized on public.lms_subjects;
create policy lms_subjects_select_authorized on public.lms_subjects
  for select to authenticated
  using (
    (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
    or (not is_personal and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_subjects_insert_instructor on public.lms_subjects;
drop policy if exists lms_subjects_insert_authorized on public.lms_subjects;
create policy lms_subjects_insert_authorized on public.lms_subjects
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.lms_is_course_instructor(course_id)
      or (is_personal and public.lms_is_enrolled(course_id))
    )
  );

drop policy if exists lms_subjects_update_instructor on public.lms_subjects;
drop policy if exists lms_subjects_update_authorized on public.lms_subjects;
create policy lms_subjects_update_authorized on public.lms_subjects
  for update to authenticated
  using (
    (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  )
  with check (
    (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_subjects_delete_instructor on public.lms_subjects;
drop policy if exists lms_subjects_delete_authorized on public.lms_subjects;
create policy lms_subjects_delete_authorized on public.lms_subjects
  for delete to authenticated
  using (
    (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

-- ============================================================================
-- 4. Study Materials (lms_materials) & Cloud Storage (storage.objects)
-- ============================================================================
drop policy if exists lms_materials_select_visible on public.lms_materials;
drop policy if exists lms_materials_select_authorized on public.lms_materials;
create policy lms_materials_select_authorized on public.lms_materials
  for select to authenticated
  using (
    (is_personal and uploaded_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
    or (not is_personal and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_materials_insert_authorized on public.lms_materials;
create policy lms_materials_insert_authorized on public.lms_materials
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (
      public.lms_is_course_instructor(course_id)
      or public.lms_is_enrolled(course_id)
    )
    and (
      is_personal
      or public.lms_is_course_instructor(course_id)
    )
    and (
      subject_id is null
      or exists (
        select 1 from public.lms_subjects s
        where s.id = subject_id
          and s.course_id = lms_materials.course_id
          and (
            not s.is_personal
            or s.created_by = auth.uid()
            or public.lms_is_course_instructor(s.course_id)
          )
      )
    )
  );

drop policy if exists lms_materials_update_authorized on public.lms_materials;
create policy lms_materials_update_authorized on public.lms_materials
  for update to authenticated
  using (
    (is_personal and uploaded_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  )
  with check (
    (is_personal and uploaded_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_materials_delete_authorized on public.lms_materials;
create policy lms_materials_delete_authorized on public.lms_materials
  for delete to authenticated
  using (
    (is_personal and uploaded_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

-- Storage policies (<course_id>/<uploader_id>/official|personal/<filename>)
drop policy if exists lms_materials_storage_insert_authenticated on storage.objects;
create policy lms_materials_storage_insert_authenticated on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'lms-materials'
    and auth.uid() is not null
    and array_length(storage.foldername(name), 1) = 3
    and (storage.foldername(name))[2] = auth.uid()::text
    and (
      (
        (storage.foldername(name))[3] = 'official'
        and public.lms_is_course_instructor(public.lms_storage_course_id(name))
      )
      or (
        (storage.foldername(name))[3] = 'personal'
        and (
          public.lms_is_course_instructor(public.lms_storage_course_id(name))
          or public.lms_is_enrolled(public.lms_storage_course_id(name))
        )
      )
    )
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
      )
      or (
        (storage.foldername(name))[3] = 'official'
        and (
          public.lms_is_course_instructor(public.lms_storage_course_id(name))
          or public.lms_is_enrolled(public.lms_storage_course_id(name))
        )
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
    and (
      (
        (storage.foldername(name))[3] = 'personal'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
      or (
        (storage.foldername(name))[3] = 'official'
        and public.lms_is_course_instructor(public.lms_storage_course_id(name))
      )
    )
  );

-- ============================================================================
-- 5. Progress (lms_progress)
-- ============================================================================
grant select, insert, update, delete on public.lms_progress to authenticated;

drop policy if exists "Progress follows student or instructor access" on public.lms_progress;
drop policy if exists lms_progress_select_authorized on public.lms_progress;
create policy lms_progress_select_authorized on public.lms_progress
  for select to authenticated
  using (student_id = auth.uid());

drop policy if exists lms_progress_insert_own on public.lms_progress;
create policy lms_progress_insert_own on public.lms_progress
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.lms_lessons l
      where l.id = lesson_id
        and (
          public.lms_is_course_instructor(l.course_id)
          or public.lms_is_enrolled(l.course_id)
        )
    )
  );

drop policy if exists lms_progress_update_own on public.lms_progress;
create policy lms_progress_update_own on public.lms_progress
  for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists lms_progress_delete_own on public.lms_progress;
create policy lms_progress_delete_own on public.lms_progress
  for delete to authenticated
  using (student_id = auth.uid());

-- ============================================================================
-- 6. Assignments / Academics (lms_activities) & Submissions (lms_submissions)
-- ============================================================================
-- Expand activity_type CHECK constraint so 'exam' and 'lab' are valid alongside existing types
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.lms_activities'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%activity_type%'
  loop
    execute format('alter table public.lms_activities drop constraint %I', v_constraint.conname);
  end loop;
end $$;

alter table public.lms_activities
  add constraint lms_activities_activity_type_check
  check (
    activity_type in (
      'assignment',
      'quiz',
      'project',
      'exam',
      'lab',
      'reading',
      'discussion',
      'other'
    )
  );

drop policy if exists lms_activities_select_visible on public.lms_activities;
create policy lms_activities_select_visible on public.lms_activities
  for select to authenticated
  using (
    public.lms_is_course_instructor(course_id)
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_activities_insert_instructor on public.lms_activities;
create policy lms_activities_insert_instructor on public.lms_activities
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_activities_update_instructor on public.lms_activities;
create policy lms_activities_update_instructor on public.lms_activities
  for update to authenticated
  using (public.lms_is_course_instructor(course_id))
  with check (public.lms_is_course_instructor(course_id));

drop policy if exists lms_activities_delete_instructor on public.lms_activities;
create policy lms_activities_delete_instructor on public.lms_activities
  for delete to authenticated
  using (public.lms_is_course_instructor(course_id));

drop policy if exists lms_submissions_select_authorized on public.lms_submissions;
create policy lms_submissions_select_authorized on public.lms_submissions
  for select to authenticated
  using (student_id = auth.uid());

drop policy if exists lms_submissions_insert_authorized on public.lms_submissions;
drop policy if exists lms_submissions_insert_own_or_admin on public.lms_submissions;
create policy lms_submissions_insert_own_or_admin on public.lms_submissions
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.lms_activities a
      where a.id = activity_id
        and (
          public.lms_is_course_instructor(a.course_id)
          or public.lms_is_enrolled(a.course_id)
        )
    )
  );

drop policy if exists lms_submissions_update_authorized on public.lms_submissions;
create policy lms_submissions_update_authorized on public.lms_submissions
  for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists lms_submissions_delete_authorized on public.lms_submissions;
drop policy if exists lms_submissions_delete_instructor_or_admin on public.lms_submissions;
create policy lms_submissions_delete_own on public.lms_submissions
  for delete to authenticated
  using (student_id = auth.uid());

-- Guard submission score integrity while letting subject owners self-score or clear scores
create or replace function public.lms_guard_submission_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_course_id uuid;
  v_max_points numeric(12, 2);
  v_can_score boolean;
begin
  select a.course_id, a.max_points
    into v_course_id, v_max_points
  from public.lms_activities a
  where a.id = new.activity_id;

  if v_course_id is null then
    raise exception 'Assignment not found';
  end if;

  v_can_score := public.lms_is_course_instructor(v_course_id);

  if new.grade is not null then
    if new.grade < 0 then
      raise exception 'Score cannot be negative';
    end if;
    if v_max_points is not null and new.grade > v_max_points then
      raise exception 'Score cannot exceed the assignment maximum points';
    end if;
  end if;

  if tg_op = 'UPDATE' and (
    new.activity_id is distinct from old.activity_id
    or new.student_id is distinct from old.student_id
  ) then
    raise exception 'Submission assignment and student cannot be changed';
  end if;

  if not v_can_score and auth.uid() is not null then
    if tg_op = 'INSERT' then
      if new.grade is not null
        or new.feedback is not null
        or new.graded_at is not null
        or new.status not in ('draft', 'submitted') then
        raise exception 'Only subject owners can record assignment scores';
      end if;
    else
      if new.grade is distinct from old.grade
        or new.feedback is distinct from old.feedback
        or new.graded_at is distinct from old.graded_at
        or new.status not in ('draft', 'submitted') then
        raise exception 'Only subject owners can update assignment scores';
      end if;
    end if;
  end if;

  if new.status in ('submitted', 'returned', 'graded') and new.submitted_at is null then
    new.submitted_at = current_timestamp;
  end if;

  if new.grade is null then
    new.graded_at = null;
    if new.status = 'graded' then
      new.status = 'submitted';
    end if;
  elsif new.status = 'graded' and new.graded_at is null then
    new.graded_at = current_timestamp;
  end if;

  return new;
end;
$function$;

-- ============================================================================
-- 7. Study Notes (lms_announcements), Calendar Events & Notifications
-- ============================================================================
drop policy if exists lms_announcements_select_visible on public.lms_announcements;
create policy lms_announcements_select_visible on public.lms_announcements
  for select to authenticated
  using (
    public.lms_is_course_instructor(course_id)
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_announcements_insert_instructor on public.lms_announcements;
create policy lms_announcements_insert_instructor on public.lms_announcements
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_announcements_update_instructor on public.lms_announcements;
create policy lms_announcements_update_instructor on public.lms_announcements
  for update to authenticated
  using (public.lms_is_course_instructor(course_id))
  with check (public.lms_is_course_instructor(course_id));

drop policy if exists lms_announcements_delete_instructor on public.lms_announcements;
create policy lms_announcements_delete_instructor on public.lms_announcements
  for delete to authenticated
  using (public.lms_is_course_instructor(course_id));

drop policy if exists lms_calendar_events_select_visible on public.lms_calendar_events;
create policy lms_calendar_events_select_visible on public.lms_calendar_events
  for select to authenticated
  using (
    user_id = auth.uid()
    or (
      course_id is not null
      and (
        public.lms_is_course_instructor(course_id)
        or (is_published and public.lms_is_enrolled(course_id))
      )
    )
  );

drop policy if exists lms_calendar_events_insert_instructor on public.lms_calendar_events;
create policy lms_calendar_events_insert_instructor on public.lms_calendar_events
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (user_id = auth.uid() and course_id is null)
      or (course_id is not null and public.lms_is_course_instructor(course_id))
    )
  );

drop policy if exists lms_calendar_events_update_instructor on public.lms_calendar_events;
create policy lms_calendar_events_update_instructor on public.lms_calendar_events
  for update to authenticated
  using (
    (user_id = auth.uid() and course_id is null)
    or (course_id is not null and public.lms_is_course_instructor(course_id))
  )
  with check (
    created_by = auth.uid()
    and (
      (user_id = auth.uid() and course_id is null)
      or (course_id is not null and public.lms_is_course_instructor(course_id))
    )
  );

drop policy if exists lms_calendar_events_delete_instructor on public.lms_calendar_events;
create policy lms_calendar_events_delete_instructor on public.lms_calendar_events
  for delete to authenticated
  using (
    (user_id = auth.uid() and course_id is null)
    or (course_id is not null and public.lms_is_course_instructor(course_id))
  );

-- Skip self-notifications when a student creates tasks/notes in their own subject
create or replace function public.lms_notify_course_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_message text;
  v_type text;
  v_actor uuid;
begin
  if tg_table_name = 'lms_announcements' then
    if not new.is_published then return new; end if;
    v_title := new.title;
    v_message := 'New study note: ' || new.title;
    v_type := 'announcement';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_activities' then
    if not new.is_published then return new; end if;
    v_title := new.title;
    v_message := 'New assignment: ' || new.title || case when new.due_at is not null then ' · Due ' || to_char(new.due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' else '' end;
    v_type := 'activity';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_materials' then
    if new.is_personal then return new; end if;
    v_title := new.title;
    v_message := 'New study material: ' || new.title;
    v_type := 'material';
    v_actor := new.uploaded_by;
  else
    return new;
  end if;

  insert into public.lms_notifications (user_id, course_id, title, message, type, created_by)
  select e.student_id, new.course_id, v_title, v_message, v_type, v_actor
  from public.lms_enrollments e
  where e.course_id = new.course_id
    and e.student_id is distinct from v_actor;

  return new;
end;
$function$;

drop policy if exists lms_notifications_select_own_or_admin on public.lms_notifications;
create policy lms_notifications_select_own_or_admin on public.lms_notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists lms_notifications_insert_instructor on public.lms_notifications;
create policy lms_notifications_insert_own on public.lms_notifications
  for insert to authenticated
  with check (user_id = auth.uid() and created_by = auth.uid());

drop policy if exists lms_notifications_update_read_state on public.lms_notifications;
create policy lms_notifications_update_read_state on public.lms_notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists lms_notifications_delete_own_or_admin on public.lms_notifications;
create policy lms_notifications_delete_own_or_admin on public.lms_notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- ============================================================================
-- 8. Activity Logs & Performance Indexes
-- ============================================================================
create table if not exists public.lms_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  course_id uuid references public.lms_courses(id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.lms_activity_logs enable row level security;
revoke all on table public.lms_activity_logs from anon, authenticated;
grant select, insert on public.lms_activity_logs to authenticated;

drop policy if exists lms_activity_logs_select on public.lms_activity_logs;
create policy lms_activity_logs_select on public.lms_activity_logs
  for select to authenticated
  using (actor_id = auth.uid());

drop policy if exists lms_activity_logs_insert on public.lms_activity_logs;
create policy lms_activity_logs_insert on public.lms_activity_logs
  for insert to authenticated
  with check (actor_id = auth.uid());

-- Composite indexes matching EduVance's filtered & ordered queries
create index if not exists lms_courses_instructor_created_idx
  on public.lms_courses (instructor_id, created_at desc);
create index if not exists lms_subjects_course_pos_created_idx
  on public.lms_subjects (course_id, position, created_at);
create index if not exists lms_materials_course_created_idx
  on public.lms_materials (course_id, created_at desc);
create index if not exists lms_announcements_course_created_idx
  on public.lms_announcements (course_id, created_at desc);
create index if not exists lms_calendar_events_user_starts_idx
  on public.lms_calendar_events (user_id, starts_at);
create index if not exists lms_submissions_student_submitted_idx
  on public.lms_submissions (student_id, submitted_at desc);
create index if not exists lms_activity_logs_actor_created_idx
  on public.lms_activity_logs (actor_id, created_at desc);

notify pgrst, 'reload schema';

commit;
