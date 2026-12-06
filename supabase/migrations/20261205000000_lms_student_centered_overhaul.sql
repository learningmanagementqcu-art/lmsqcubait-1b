-- Capstone LMS Overhaul: Student-Centered & Admin-Managed Security Migration
-- Preserves all existing courses, lessons, enrollments, materials, and user records.
-- Run this migration in the Supabase SQL Editor (Dashboard -> SQL Editor).

begin;

-- 1. Enrich lms_profiles with email + last_active_at for Admin monitoring & login reliability
alter table public.lms_profiles
  add column if not exists email text,
  add column if not exists last_active_at timestamptz;

-- Backfill email from auth.users for existing profiles (preserving all existing rows and roles)
update public.lms_profiles p
set email = u.email
from auth.users u
where p.id = u.id
  and (p.email is null or p.email is distinct from u.email);

-- 2. Automatic secure profile creation trigger on auth.users signup
-- ALWAYS assigns 'student' role on public registration; never trusts client metadata for privilege escalation.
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
    coalesce(v_full_name, split_part(coalesce(new.email, 'Student'), '@', 1)),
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

-- Keep email synced when updated in auth.users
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

-- 3. Prevent non-admins from elevating role on insert OR update
create or replace function public.lms_protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.lms_is_admin() then
      new.role := 'student';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed';
  end if;

  if new.role is distinct from old.role
    and auth.uid() is not null
    and not public.lms_is_admin() then
    raise exception 'Only administrators can change profile roles';
  end if;

  if new.role = 'admin' and new.id = auth.uid() and old.role <> 'admin' then
    raise exception 'Self-promotion is not permitted';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_lms_profiles_protect_role on public.lms_profiles;
create trigger trg_lms_profiles_protect_role
  before insert or update on public.lms_profiles
  for each row execute function public.lms_protect_profile_role();

-- 4. Activity logs table for Admin auditing & Student learning activity history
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

create index if not exists lms_activity_logs_created_idx
  on public.lms_activity_logs (created_at desc);
create index if not exists lms_activity_logs_actor_idx
  on public.lms_activity_logs (actor_id, created_at desc);

alter table public.lms_activity_logs enable row level security;
revoke all on table public.lms_activity_logs from anon, authenticated;
grant select, insert on public.lms_activity_logs to authenticated;

drop policy if exists lms_activity_logs_select on public.lms_activity_logs;
create policy lms_activity_logs_select on public.lms_activity_logs
  for select to authenticated
  using (public.lms_is_admin() or actor_id = auth.uid());

drop policy if exists lms_activity_logs_insert on public.lms_activity_logs;
create policy lms_activity_logs_insert on public.lms_activity_logs
  for insert to authenticated
  with check (actor_id = auth.uid() or public.lms_is_admin());

-- 5. Strengthen Student-Centered & Admin-Only Official Course Management RLS
-- Students NEVER automatically see all courses; only enrolled courses (or admin sees all).
drop policy if exists lms_courses_select_private on public.lms_courses;
create policy lms_courses_select_private on public.lms_courses
  for select to authenticated
  using (
    public.lms_is_admin()
    or public.lms_is_enrolled(lms_courses.id)
  );

drop policy if exists lms_courses_insert_instructor on public.lms_courses;
drop policy if exists lms_courses_insert_admin on public.lms_courses;
create policy lms_courses_insert_admin on public.lms_courses
  for insert to authenticated
  with check (public.lms_is_admin());

drop policy if exists lms_courses_update_owner_or_admin on public.lms_courses;
drop policy if exists lms_courses_update_admin on public.lms_courses;
create policy lms_courses_update_admin on public.lms_courses
  for update to authenticated
  using (public.lms_is_admin())
  with check (public.lms_is_admin());

drop policy if exists lms_courses_delete_owner_or_admin on public.lms_courses;
drop policy if exists lms_courses_delete_admin on public.lms_courses;
create policy lms_courses_delete_admin on public.lms_courses
  for delete to authenticated
  using (public.lms_is_admin());

-- Restrict course creation trigger to administrators only
create or replace function public.lms_guard_course_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null and not public.lms_is_admin() then
    raise exception 'Only administrators can create official courses';
  end if;
  return new;
end;
$function$;

-- Lessons: students can read lessons of enrolled courses; only admins can create/edit/delete
drop policy if exists lms_lessons_select_authorized on public.lms_lessons;
create policy lms_lessons_select_authorized on public.lms_lessons
  for select to authenticated
  using (
    public.lms_is_admin()
    or public.lms_is_enrolled(lms_lessons.course_id)
  );

drop policy if exists lms_lessons_insert_instructor on public.lms_lessons;
drop policy if exists lms_lessons_insert_admin on public.lms_lessons;
create policy lms_lessons_insert_admin on public.lms_lessons
  for insert to authenticated
  with check (public.lms_is_admin());

drop policy if exists lms_lessons_update_instructor on public.lms_lessons;
drop policy if exists lms_lessons_update_admin on public.lms_lessons;
create policy lms_lessons_update_admin on public.lms_lessons
  for update to authenticated
  using (public.lms_is_admin())
  with check (public.lms_is_admin());

drop policy if exists lms_lessons_delete_instructor on public.lms_lessons;
drop policy if exists lms_lessons_delete_admin on public.lms_lessons;
create policy lms_lessons_delete_admin on public.lms_lessons
  for delete to authenticated
  using (public.lms_is_admin());

-- Enrollments: students see own enrollments; admins manage all enrollments
drop policy if exists lms_enrollments_select_authorized on public.lms_enrollments;
create policy lms_enrollments_select_authorized on public.lms_enrollments
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
  );

drop policy if exists lms_enrollments_insert_admin on public.lms_enrollments;
create policy lms_enrollments_insert_admin on public.lms_enrollments
  for insert to authenticated
  with check (public.lms_is_admin());

drop policy if exists lms_enrollments_delete_authorized on public.lms_enrollments;
create policy lms_enrollments_delete_authorized on public.lms_enrollments
  for delete to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
  );

-- Subjects: personal subjects for enrolled students; official subjects managed by admins
drop policy if exists lms_subjects_select_authorized on public.lms_subjects;
create policy lms_subjects_select_authorized on public.lms_subjects
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or (not is_personal and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_subjects_insert_authorized on public.lms_subjects;
create policy lms_subjects_insert_authorized on public.lms_subjects
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (is_personal and (public.lms_is_admin() or public.lms_is_enrolled(course_id)))
      or (not is_personal and public.lms_is_admin())
    )
  );

drop policy if exists lms_subjects_update_authorized on public.lms_subjects;
create policy lms_subjects_update_authorized on public.lms_subjects
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
  )
  with check (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
  );

drop policy if exists lms_subjects_delete_authorized on public.lms_subjects;
create policy lms_subjects_delete_authorized on public.lms_subjects
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
  );

-- Materials: official materials managed by admins; personal materials by enrolled students
drop policy if exists lms_materials_select_authorized on public.lms_materials;
create policy lms_materials_select_authorized on public.lms_materials
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (not is_personal and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_materials_insert_authorized on public.lms_materials;
create policy lms_materials_insert_authorized on public.lms_materials
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (public.lms_is_admin() or public.lms_is_enrolled(course_id))
    and (is_personal or public.lms_is_admin())
    and (
      subject_id is null
      or exists (
        select 1 from public.lms_subjects s
        where s.id = subject_id
          and s.course_id = lms_materials.course_id
          and (not s.is_personal or s.created_by = auth.uid())
      )
    )
  );

drop policy if exists lms_materials_update_authorized on public.lms_materials;
create policy lms_materials_update_authorized on public.lms_materials
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
  )
  with check (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
  );

drop policy if exists lms_materials_delete_authorized on public.lms_materials;
create policy lms_materials_delete_authorized on public.lms_materials
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
  );

-- Announcements: enrolled students read published announcements; admins manage all
drop policy if exists lms_announcements_select_visible on public.lms_announcements;
create policy lms_announcements_select_visible on public.lms_announcements
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_announcements_insert_instructor on public.lms_announcements;
create policy lms_announcements_insert_instructor on public.lms_announcements
  for insert to authenticated
  with check (created_by = auth.uid() and public.lms_is_admin());

drop policy if exists lms_announcements_update_instructor on public.lms_announcements;
create policy lms_announcements_update_instructor on public.lms_announcements
  for update to authenticated
  using (public.lms_is_admin())
  with check (public.lms_is_admin());

drop policy if exists lms_announcements_delete_instructor on public.lms_announcements;
create policy lms_announcements_delete_instructor on public.lms_announcements
  for delete to authenticated
  using (public.lms_is_admin());

-- Activities: enrolled students read published activities; admins manage all
drop policy if exists lms_activities_select_visible on public.lms_activities;
create policy lms_activities_select_visible on public.lms_activities
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_activities_insert_instructor on public.lms_activities;
create policy lms_activities_insert_instructor on public.lms_activities
  for insert to authenticated
  with check (created_by = auth.uid() and public.lms_is_admin());

drop policy if exists lms_activities_update_instructor on public.lms_activities;
create policy lms_activities_update_instructor on public.lms_activities
  for update to authenticated
  using (public.lms_is_admin())
  with check (public.lms_is_admin());

drop policy if exists lms_activities_delete_instructor on public.lms_activities;
create policy lms_activities_delete_instructor on public.lms_activities
  for delete to authenticated
  using (public.lms_is_admin());

-- Submissions: students read/write own submissions; admins review/grade/delete all
drop policy if exists lms_submissions_select_authorized on public.lms_submissions;
create policy lms_submissions_select_authorized on public.lms_submissions
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
  );

drop policy if exists lms_submissions_update_authorized on public.lms_submissions;
create policy lms_submissions_update_authorized on public.lms_submissions
  for update to authenticated
  using (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and grade is null
      and exists (
        select 1 from public.lms_activities a
        where a.id = activity_id
          and a.is_published
          and public.lms_is_enrolled(a.course_id)
      )
    )
  )
  with check (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and grade is null
      and exists (
        select 1 from public.lms_activities a
        where a.id = activity_id
          and a.is_published
          and public.lms_is_enrolled(a.course_id)
      )
    )
  );

drop policy if exists lms_submissions_delete_instructor_or_admin on public.lms_submissions;
create policy lms_submissions_delete_instructor_or_admin on public.lms_submissions
  for delete to authenticated
  using (public.lms_is_admin());

-- Calendar Events: students manage personal events; admins manage course events
drop policy if exists lms_calendar_events_select_visible on public.lms_calendar_events;
create policy lms_calendar_events_select_visible on public.lms_calendar_events
  for select to authenticated
  using (
    public.lms_is_admin()
    or user_id = auth.uid()
    or (course_id is not null and is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_calendar_events_insert_instructor on public.lms_calendar_events;
create policy lms_calendar_events_insert_instructor on public.lms_calendar_events
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or (created_by = auth.uid() and user_id = auth.uid() and course_id is null)
  );

drop policy if exists lms_calendar_events_update_instructor on public.lms_calendar_events;
create policy lms_calendar_events_update_instructor on public.lms_calendar_events
  for update to authenticated
  using (public.lms_is_admin() or (user_id = auth.uid() and course_id is null))
  with check (public.lms_is_admin() or (created_by = auth.uid() and user_id = auth.uid() and course_id is null));

drop policy if exists lms_calendar_events_delete_instructor on public.lms_calendar_events;
create policy lms_calendar_events_delete_instructor on public.lms_calendar_events
  for delete to authenticated
  using (public.lms_is_admin() or (user_id = auth.uid() and course_id is null));

-- Notifications: users read/mark-read own notifications; admins send/manage notifications
drop policy if exists lms_notifications_insert_instructor on public.lms_notifications;
create policy lms_notifications_insert_instructor on public.lms_notifications
  for insert to authenticated
  with check (created_by = auth.uid() and public.lms_is_admin());

-- Progress: allow enrolled students to insert/update/delete own progress (for mark incomplete toggle)
grant select, insert, update, delete on public.lms_progress to authenticated;

drop policy if exists lms_progress_select_authorized on public.lms_progress;
create policy lms_progress_select_authorized on public.lms_progress
  for select to authenticated
  using (student_id = auth.uid() or public.lms_is_admin());

drop policy if exists lms_progress_delete_own on public.lms_progress;
create policy lms_progress_delete_own on public.lms_progress
  for delete to authenticated
  using (student_id = auth.uid() or public.lms_is_admin());

-- Remove legacy cross-student profile exposure policy if not needed
drop policy if exists lms_profiles_select_course_students on public.lms_profiles;

-- Ensure join_course logs enrollment activity cleanly
create or replace function public.lms_join_course(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_join_code, '')));
  v_course_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in before joining a course';
  end if;
  if v_code !~ '^[A-Z0-9]{8,16}$' then
    raise exception 'Enter a valid course code';
  end if;

  select c.id into v_course_id
  from public.lms_courses c
  where c.join_code = v_code and c.is_published;

  if v_course_id is null then
    raise exception 'Course code is invalid or the course is not open';
  end if;

  insert into public.lms_enrollments (course_id, student_id)
  values (v_course_id, v_user_id)
  on conflict (course_id, student_id) do nothing;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (v_user_id, v_course_id, 'enrolled_via_code', 'course', v_course_id::text, jsonb_build_object('join_code', v_code));

  return v_course_id;
end;
$function$;

revoke all on function public.lms_join_course(text) from public;
grant execute on function public.lms_join_course(text) to authenticated;

-- Admin-only helper to promote an existing account safely by email (runnable from SQL Editor):
-- Example: update public.lms_profiles set role = 'admin' where email = 'admin@qcu.edu.ph';

notify pgrst, 'reload schema';

commit;
