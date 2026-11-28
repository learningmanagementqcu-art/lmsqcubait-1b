begin;

alter table public.lms_courses
  add column if not exists university text,
  add column if not exists department text,
  add column if not exists program text,
  add column if not exists year_level text,
  add column if not exists semester text;

create table if not exists public.lms_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student'
    check (role in ('student', 'instructor', 'admin')),
  full_name text,
  university text,
  program text,
  year_level text,
  semester text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Backfill known LMS participants only; admin privileges are never inferred.
insert into public.lms_profiles (id, role)
select
  u.id,
  case
    when exists (
      select 1 from public.lms_courses c where c.instructor_id = u.id
    ) then 'instructor'
    else 'student'
  end
from auth.users u
where exists (
    select 1 from public.lms_courses c where c.instructor_id = u.id
  )
  or exists (
    select 1 from public.lms_enrollments e where e.student_id = u.id
  )
on conflict (id) do nothing;

create table if not exists public.lms_subjects (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  title text not null,
  code text,
  description text,
  year_level text,
  semester text,
  position integer not null default 0 check (position >= 0),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  is_personal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_subjects_id_course_key unique (id, course_id)
);

create table if not exists public.lms_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  subject_id uuid,
  uploaded_by uuid not null default auth.uid()
    references auth.users(id) on delete restrict,
  title text not null,
  description text,
  content_text text,
  material_type text not null default 'document'
    check (length(btrim(material_type)) > 0),
  storage_path text,
  external_url text,
  is_personal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_materials_subject_course_fkey
    foreign key (subject_id, course_id)
    references public.lms_subjects(id, course_id)
    on delete cascade
);

alter table public.lms_materials add column if not exists content_text text;

create table if not exists public.lms_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  course_id uuid references public.lms_courses(id) on delete cascade,
  lesson_id uuid references public.lms_lessons(id) on delete cascade,
  subject_id uuid references public.lms_subjects(id) on delete cascade,
  material_id uuid references public.lms_materials(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint lms_bookmarks_exactly_one_target_check check (
    (course_id is not null)::integer
    + (lesson_id is not null)::integer
    + (subject_id is not null)::integer
    + (material_id is not null)::integer
    = 1
  )
);

create table if not exists public.lms_announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  title text not null,
  content text not null,
  is_published boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lms_calendar_events (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.lms_courses(id) on delete cascade,
  user_id uuid default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  event_type text not null default 'event'
    check (event_type in ('class', 'assignment', 'exam', 'event', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  is_published boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_calendar_events_time_range_check check (
    ends_at is null or ends_at >= starts_at
  ),
  constraint lms_calendar_events_owner_check check (
    (course_id is not null)::integer + (user_id is not null)::integer = 1
  )
);

create table if not exists public.lms_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.lms_courses(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info',
  is_read boolean not null default false,
  read_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.lms_activities (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  subject_id uuid,
  title text not null,
  description text,
  activity_type text not null default 'assignment'
    check (activity_type in ('assignment', 'quiz', 'project', 'reading', 'discussion', 'other')),
  due_at timestamptz,
  max_points numeric(12, 2) check (max_points >= 0),
  is_published boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_activities_subject_course_fkey
    foreign key (subject_id, course_id)
    references public.lms_subjects(id, course_id)
    on delete cascade
);

create table if not exists public.lms_submissions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.lms_activities(id) on delete cascade,
  student_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  content text,
  attachment_path text,
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'returned', 'graded')),
  submitted_at timestamptz,
  grade numeric(12, 2) check (grade >= 0),
  feedback text,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_submissions_activity_student_key unique (activity_id, student_id)
);

-- These definer helpers avoid RLS recursion; the empty search_path prevents object shadowing.
create or replace function public.lms_is_enrolled(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.lms_enrollments e
    where e.course_id = p_course_id
      and e.student_id = auth.uid()
  );
$function$;

create or replace function public.lms_is_course_instructor(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.lms_courses c
    where c.id = p_course_id
      and c.instructor_id = auth.uid()
  );
$function$;

create or replace function public.lms_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.lms_profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$function$;

create or replace function public.lms_storage_course_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $function$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then (storage.foldername(p_name))[1]::uuid
    else null
  end;
$function$;

revoke all on function public.lms_is_enrolled(uuid) from public;
revoke all on function public.lms_is_course_instructor(uuid) from public;
revoke all on function public.lms_is_admin() from public;
revoke all on function public.lms_storage_course_id(text) from public;

grant execute on function public.lms_is_enrolled(uuid) to authenticated;
grant execute on function public.lms_is_course_instructor(uuid) to authenticated;
grant execute on function public.lms_is_admin() to authenticated;
grant execute on function public.lms_storage_course_id(text) to authenticated;

create or replace function public.lms_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at = current_timestamp;
  return new;
end;
$function$;

create or replace function public.lms_prevent_identity_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.id is distinct from old.id then
    raise exception 'Record IDs cannot be changed';
  end if;

  if tg_table_name = 'lms_courses' then
    if new.instructor_id is distinct from old.instructor_id then
      raise exception 'Course ownership cannot be changed';
    end if;
  elsif tg_table_name = 'lms_lessons' then
    if new.course_id is distinct from old.course_id then
      raise exception 'Lessons cannot be moved between courses';
    end if;
  elsif tg_table_name = 'lms_enrollments' then
    if new.course_id is distinct from old.course_id
      or new.student_id is distinct from old.student_id then
      raise exception 'Enrollment identity cannot be changed';
    end if;
  elsif tg_table_name = 'lms_progress' then
    if new.lesson_id is distinct from old.lesson_id
      or new.student_id is distinct from old.student_id then
      raise exception 'Progress identity cannot be changed';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.lms_prevent_identity_change() from public;

create or replace function public.lms_protect_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed';
  end if;

  -- Authenticated non-admins may edit their profile but cannot change their role.
  if new.role is distinct from old.role
    and auth.uid() is not null
    and not public.lms_is_admin() then
    raise exception 'Only administrators can change profile roles';
  end if;

  return new;
end;
$function$;

create or replace function public.lms_guard_course_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null
    and not exists (
      select 1 from public.lms_profiles p
      where p.id = auth.uid()
        and p.role in ('instructor', 'admin')
    ) then
    raise exception 'Only instructors and administrators can create official courses';
  end if;

  return new;
end;
$function$;

revoke all on function public.lms_guard_course_create() from public;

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
    v_message := 'New announcement: ' || new.title;
    v_type := 'announcement';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_activities' then
    if not new.is_published then return new; end if;
    v_title := new.title;
    v_message := 'New activity: ' || new.title || case when new.due_at is not null then ' · Due ' || to_char(new.due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' else '' end;
    v_type := 'activity';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_materials' then
    if new.is_personal then return new; end if;
    v_title := new.title;
    v_message := 'New learning material: ' || new.title;
    v_type := 'material';
    v_actor := new.uploaded_by;
  else
    return new;
  end if;

  insert into public.lms_notifications (user_id, course_id, title, message, type, created_by)
  select e.student_id, new.course_id, v_title, v_message, v_type, v_actor
  from public.lms_enrollments e
  where e.course_id = new.course_id;

  return new;
end;
$function$;

revoke all on function public.lms_notify_course_members() from public;

create or replace function public.lms_guard_submission_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_course_id uuid;
  v_max_points numeric(12, 2);
  v_can_grade boolean;
begin
  select a.course_id, a.max_points
    into v_course_id, v_max_points
  from public.lms_activities a
  where a.id = new.activity_id;

  v_can_grade := public.lms_is_admin()
    or (v_course_id is not null and public.lms_is_course_instructor(v_course_id));

  if new.grade is not null
    and v_max_points is not null
    and new.grade > v_max_points then
    raise exception 'Grade cannot exceed the activity maximum points';
  end if;

  -- Students may submit work but cannot alter grades or instructor-only status fields.
  if auth.uid() is not null and not v_can_grade then
    if tg_op = 'INSERT' then
      if new.grade is not null
        or new.feedback is not null
        or new.graded_at is not null
        or new.status not in ('draft', 'submitted') then
        raise exception 'Students cannot set grading fields';
      end if;
    else
      if new.activity_id is distinct from old.activity_id
        or new.student_id is distinct from old.student_id then
        raise exception 'Submission activity and student cannot be changed';
      end if;

      if old.status = 'graded' then
        raise exception 'Graded submissions are read-only for students';
      end if;

      if new.grade is distinct from old.grade
        or new.feedback is distinct from old.feedback
        or new.graded_at is distinct from old.graded_at
        or new.status not in ('draft', 'submitted') then
        raise exception 'Students cannot set grading fields';
      end if;
    end if;
  elsif tg_op = 'UPDATE'
    and (new.activity_id is distinct from old.activity_id
      or new.student_id is distinct from old.student_id) then
    raise exception 'Submission activity and student cannot be changed';
  end if;

  if new.status in ('submitted', 'returned', 'graded')
    and new.submitted_at is null then
    new.submitted_at = current_timestamp;
  end if;

  if new.status = 'graded' and v_can_grade and new.graded_at is null then
    new.graded_at = current_timestamp;
  end if;

  return new;
end;
$function$;

alter table public.lms_courses enable row level security;
alter table public.lms_enrollments enable row level security;
alter table public.lms_lessons enable row level security;
alter table public.lms_progress enable row level security;
alter table public.lms_profiles enable row level security;
alter table public.lms_subjects enable row level security;
alter table public.lms_materials enable row level security;
alter table public.lms_bookmarks enable row level security;
alter table public.lms_announcements enable row level security;
alter table public.lms_calendar_events enable row level security;
alter table public.lms_notifications enable row level security;
alter table public.lms_activities enable row level security;
alter table public.lms_submissions enable row level security;

revoke all on table public.lms_courses, public.lms_enrollments, public.lms_lessons,
  public.lms_progress, public.lms_profiles, public.lms_subjects, public.lms_materials,
  public.lms_bookmarks, public.lms_announcements, public.lms_calendar_events,
  public.lms_notifications, public.lms_activities, public.lms_submissions
  from anon, authenticated;
grant select on public.lms_courses to anon;

grant select, insert, update, delete on public.lms_courses to authenticated;
grant select, insert, delete on public.lms_enrollments to authenticated;
grant select, insert, update, delete on public.lms_lessons to authenticated;
grant select, insert, update on public.lms_progress to authenticated;
grant select, insert, update, delete on public.lms_profiles to authenticated;
grant select, insert, update, delete on public.lms_subjects to authenticated;
grant select, insert, update, delete on public.lms_materials to authenticated;
grant select, insert, update, delete on public.lms_bookmarks to authenticated;
grant select, insert, update, delete on public.lms_announcements to authenticated;
grant select, insert, update, delete on public.lms_calendar_events to authenticated;
grant select, insert, update, delete on public.lms_notifications to authenticated;
grant select, insert, update, delete on public.lms_activities to authenticated;
grant select, insert, update, delete on public.lms_submissions to authenticated;

drop policy if exists "Published courses are viewable" on public.lms_courses;
create policy "Published courses are viewable" on public.lms_courses
  for select to anon, authenticated
  using (is_published or instructor_id = auth.uid());

drop policy if exists lms_courses_select_admin on public.lms_courses;
create policy lms_courses_select_admin on public.lms_courses
  for select to authenticated
  using (public.lms_is_admin());

drop policy if exists "Signed-in users can create courses as instructor" on public.lms_courses;
create policy "Signed-in users can create courses as instructor" on public.lms_courses
  for insert to authenticated
  with check (instructor_id = auth.uid());

drop policy if exists "Instructors update own courses" on public.lms_courses;
create policy "Instructors update own courses" on public.lms_courses
  for update to authenticated
  using (instructor_id = auth.uid() or public.lms_is_admin())
  with check (instructor_id = auth.uid() or public.lms_is_admin());

drop policy if exists "Instructors delete own courses" on public.lms_courses;
create policy "Instructors delete own courses" on public.lms_courses
  for delete to authenticated
  using (instructor_id = auth.uid() or public.lms_is_admin());

drop policy if exists "Enrollments follow student or instructor access" on public.lms_enrollments;
create policy "Enrollments follow student or instructor access" on public.lms_enrollments
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists "Students enroll themselves in published courses" on public.lms_enrollments;
create policy "Students enroll themselves in published courses" on public.lms_enrollments
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and exists (
        select 1 from public.lms_courses c
        where c.id = course_id and c.is_published
      )
    )
  );

drop policy if exists "Students withdraw own enrollment" on public.lms_enrollments;
create policy "Students withdraw own enrollment" on public.lms_enrollments
  for delete to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists "Course lessons follow access rules" on public.lms_lessons;
create policy "Course lessons follow access rules" on public.lms_lessons
  for select to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
    or exists (
      select 1 from public.lms_enrollments e
      where e.course_id = lms_lessons.course_id and e.student_id = auth.uid()
    )
    or (
      is_preview
      and exists (
        select 1 from public.lms_courses c
        where c.id = course_id and c.is_published
      )
    )
  );

drop policy if exists "Instructors add lessons to own courses" on public.lms_lessons;
create policy "Instructors add lessons to own courses" on public.lms_lessons
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists "Instructors update lessons in own courses" on public.lms_lessons;
create policy "Instructors update lessons in own courses" on public.lms_lessons
  for update to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  )
  with check (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists "Instructors delete lessons in own courses" on public.lms_lessons;
create policy "Instructors delete lessons in own courses" on public.lms_lessons
  for delete to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists "Progress follows student or instructor access" on public.lms_progress;
create policy "Progress follows student or instructor access" on public.lms_progress
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1
      from public.lms_lessons l
      join public.lms_courses c on c.id = l.course_id
      where l.id = lesson_id and c.instructor_id = auth.uid()
    )
  );

drop policy if exists lms_profiles_select_own_or_admin on public.lms_profiles;
create policy lms_profiles_select_own_or_admin on public.lms_profiles
  for select to authenticated
  using (id = auth.uid() or public.lms_is_admin());

drop policy if exists lms_profiles_insert_own_or_admin on public.lms_profiles;
create policy lms_profiles_insert_own_or_admin on public.lms_profiles
  for insert to authenticated
  with check (
    (id = auth.uid() and role = 'student')
    or public.lms_is_admin()
  );

drop policy if exists lms_profiles_update_own_or_admin on public.lms_profiles;
create policy lms_profiles_update_own_or_admin on public.lms_profiles
  for update to authenticated
  using (id = auth.uid() or public.lms_is_admin())
  with check (
    public.lms_is_admin()
    or (
      id = auth.uid()
      and role = (select current_profile.role from public.lms_profiles current_profile where current_profile.id = auth.uid())
    )
  );

drop policy if exists lms_profiles_delete_admin on public.lms_profiles;
create policy lms_profiles_delete_admin on public.lms_profiles
  for delete to authenticated
  using (public.lms_is_admin());

drop policy if exists lms_subjects_select_course_members on public.lms_subjects;
create policy lms_subjects_select_course_members on public.lms_subjects
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
    or public.lms_is_enrolled(course_id)
  );

drop policy if exists lms_subjects_insert_instructor on public.lms_subjects;
create policy lms_subjects_insert_instructor on public.lms_subjects
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      is_personal
      or public.lms_is_admin()
      or public.lms_is_course_instructor(course_id)
    )
  );

drop policy if exists lms_subjects_update_instructor on public.lms_subjects;
create policy lms_subjects_update_instructor on public.lms_subjects
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  )
  with check (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_subjects_delete_instructor on public.lms_subjects;
create policy lms_subjects_delete_instructor on public.lms_subjects
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_materials_select_visible on public.lms_materials;
create policy lms_materials_select_visible on public.lms_materials
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (
      not is_personal
      and (
        public.lms_is_course_instructor(course_id)
        or public.lms_is_enrolled(course_id)
      )
    )
  );

drop policy if exists lms_materials_insert_authorized on public.lms_materials;
create policy lms_materials_insert_authorized on public.lms_materials
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (
      public.lms_is_admin()
      or public.lms_is_course_instructor(course_id)
      or public.lms_is_enrolled(course_id)
    )
    and (
      is_personal
      or public.lms_is_admin()
      or public.lms_is_course_instructor(course_id)
    )
  );

drop policy if exists lms_materials_update_authorized on public.lms_materials;
create policy lms_materials_update_authorized on public.lms_materials
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (
      not is_personal
      and (
        public.lms_is_course_instructor(course_id)
        or public.lms_is_enrolled(course_id)
      )
    )
  )
  with check (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (
      not is_personal
      and public.lms_is_course_instructor(course_id)
    )
  );

drop policy if exists lms_materials_delete_authorized on public.lms_materials;
create policy lms_materials_delete_authorized on public.lms_materials
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (
      not is_personal
      and public.lms_is_course_instructor(course_id)
    )
  );

drop policy if exists lms_bookmarks_select_own on public.lms_bookmarks;
create policy lms_bookmarks_select_own on public.lms_bookmarks
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists lms_bookmarks_insert_own_accessible on public.lms_bookmarks;
create policy lms_bookmarks_insert_own_accessible on public.lms_bookmarks
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      (course_id is not null and exists (
        select 1 from public.lms_courses c where c.id = course_id
      ))
      or (lesson_id is not null and exists (
        select 1 from public.lms_lessons l where l.id = lesson_id
      ))
      or (subject_id is not null and exists (
        select 1 from public.lms_subjects s where s.id = subject_id
      ))
      or (material_id is not null and exists (
        select 1 from public.lms_materials m where m.id = material_id
      ))
    )
  );

drop policy if exists lms_bookmarks_update_own_accessible on public.lms_bookmarks;
create policy lms_bookmarks_update_own_accessible on public.lms_bookmarks
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      (course_id is not null and exists (
        select 1 from public.lms_courses c where c.id = course_id
      ))
      or (lesson_id is not null and exists (
        select 1 from public.lms_lessons l where l.id = lesson_id
      ))
      or (subject_id is not null and exists (
        select 1 from public.lms_subjects s where s.id = subject_id
      ))
      or (material_id is not null and exists (
        select 1 from public.lms_materials m where m.id = material_id
      ))
    )
  );

drop policy if exists lms_bookmarks_delete_own on public.lms_bookmarks;
create policy lms_bookmarks_delete_own on public.lms_bookmarks
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists lms_announcements_select_visible on public.lms_announcements;
create policy lms_announcements_select_visible on public.lms_announcements
  for select to authenticated
  using (
    public.lms_is_admin()
    or public.lms_is_course_instructor(course_id)
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_announcements_insert_instructor on public.lms_announcements;
create policy lms_announcements_insert_instructor on public.lms_announcements
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (public.lms_is_admin() or public.lms_is_course_instructor(course_id))
  );

drop policy if exists lms_announcements_update_instructor on public.lms_announcements;
create policy lms_announcements_update_instructor on public.lms_announcements
  for update to authenticated
  using (public.lms_is_admin() or public.lms_is_course_instructor(course_id))
  with check (public.lms_is_admin() or public.lms_is_course_instructor(course_id));

drop policy if exists lms_announcements_delete_instructor on public.lms_announcements;
create policy lms_announcements_delete_instructor on public.lms_announcements
  for delete to authenticated
  using (public.lms_is_admin() or public.lms_is_course_instructor(course_id));

drop policy if exists lms_calendar_events_select_visible on public.lms_calendar_events;
create policy lms_calendar_events_select_visible on public.lms_calendar_events
  for select to authenticated
  using (
    public.lms_is_admin()
    or (user_id = auth.uid())
    or public.lms_is_course_instructor(course_id)
    or (course_id is not null and is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_calendar_events_insert_instructor on public.lms_calendar_events;
create policy lms_calendar_events_insert_instructor on public.lms_calendar_events
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or (
      created_by = auth.uid()
      and (
        (user_id = auth.uid() and course_id is null)
        or (course_id is not null and public.lms_is_course_instructor(course_id))
      )
    )
  );

drop policy if exists lms_calendar_events_update_instructor on public.lms_calendar_events;
create policy lms_calendar_events_update_instructor on public.lms_calendar_events
  for update to authenticated
  using (
    public.lms_is_admin()
    or (user_id = auth.uid() and course_id is null)
    or public.lms_is_course_instructor(course_id)
  )
  with check (
    public.lms_is_admin()
    or (
      created_by = auth.uid()
      and (
        (user_id = auth.uid() and course_id is null)
        or (course_id is not null and public.lms_is_course_instructor(course_id))
      )
    )
  );

drop policy if exists lms_calendar_events_delete_instructor on public.lms_calendar_events;
create policy lms_calendar_events_delete_instructor on public.lms_calendar_events
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (user_id = auth.uid() and course_id is null)
    or public.lms_is_course_instructor(course_id)
  );

drop policy if exists lms_notifications_select_own_or_admin on public.lms_notifications;
create policy lms_notifications_select_own_or_admin on public.lms_notifications
  for select to authenticated
  using (user_id = auth.uid() or public.lms_is_admin());

drop policy if exists lms_notifications_insert_instructor on public.lms_notifications;
create policy lms_notifications_insert_instructor on public.lms_notifications
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.lms_is_admin()
      or (
        course_id is not null
        and public.lms_is_course_instructor(course_id)
        and exists (
          select 1 from public.lms_enrollments e
          where e.course_id = lms_notifications.course_id and e.student_id = user_id
        )
      )
    )
  );

drop policy if exists lms_notifications_update_read_state on public.lms_notifications;
create policy lms_notifications_update_read_state on public.lms_notifications
  for update to authenticated
  using (user_id = auth.uid() or public.lms_is_admin())
  with check (user_id = auth.uid() or public.lms_is_admin());

drop policy if exists lms_notifications_delete_own_or_admin on public.lms_notifications;
create policy lms_notifications_delete_own_or_admin on public.lms_notifications
  for delete to authenticated
  using (user_id = auth.uid() or public.lms_is_admin());

revoke update on public.lms_notifications from authenticated;
grant update (is_read, read_at) on public.lms_notifications to authenticated;

drop policy if exists lms_activities_select_visible on public.lms_activities;
create policy lms_activities_select_visible on public.lms_activities
  for select to authenticated
  using (
    public.lms_is_admin()
    or public.lms_is_course_instructor(course_id)
    or (is_published and public.lms_is_enrolled(course_id))
  );

drop policy if exists lms_activities_insert_instructor on public.lms_activities;
create policy lms_activities_insert_instructor on public.lms_activities
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (public.lms_is_admin() or public.lms_is_course_instructor(course_id))
  );

drop policy if exists lms_activities_update_instructor on public.lms_activities;
create policy lms_activities_update_instructor on public.lms_activities
  for update to authenticated
  using (public.lms_is_admin() or public.lms_is_course_instructor(course_id))
  with check (public.lms_is_admin() or public.lms_is_course_instructor(course_id));

drop policy if exists lms_activities_delete_instructor on public.lms_activities;
create policy lms_activities_delete_instructor on public.lms_activities
  for delete to authenticated
  using (public.lms_is_admin() or public.lms_is_course_instructor(course_id));

drop policy if exists lms_submissions_select_authorized on public.lms_submissions;
create policy lms_submissions_select_authorized on public.lms_submissions
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
  );

drop policy if exists lms_submissions_insert_authorized on public.lms_submissions;
create policy lms_submissions_insert_authorized on public.lms_submissions
  for insert to authenticated
  with check (
    exists (
      select 1 from public.lms_activities a where a.id = activity_id
    )
    and (
      public.lms_is_admin()
      or (
        student_id = auth.uid()
        and exists (
          select 1
          from public.lms_activities a
          where a.id = activity_id
            and a.is_published
        )
        and public.lms_is_enrolled(
          (select a.course_id from public.lms_activities a where a.id = activity_id)
        )
      )
      or exists (
        select 1
        from public.lms_activities a
        where a.id = activity_id
          and public.lms_is_course_instructor(a.course_id)
      )
    )
  );

drop policy if exists lms_submissions_update_authorized on public.lms_submissions;
create policy lms_submissions_update_authorized on public.lms_submissions
  for update to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
  )
  with check (
    exists (
      select 1 from public.lms_activities a where a.id = activity_id
    )
    and (
      public.lms_is_admin()
      or (
        student_id = auth.uid()
        and exists (
          select 1
          from public.lms_activities a
          where a.id = activity_id
            and a.is_published
        )
        and public.lms_is_enrolled(
          (select a.course_id from public.lms_activities a where a.id = activity_id)
        )
      )
      or exists (
        select 1
        from public.lms_activities a
        where a.id = activity_id
          and public.lms_is_course_instructor(a.course_id)
      )
    )
  );

drop policy if exists lms_submissions_delete_authorized on public.lms_submissions;
create policy lms_submissions_delete_authorized on public.lms_submissions
  for delete to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
  );

drop trigger if exists trg_lms_materials_notify_members on public.lms_materials;
create trigger trg_lms_materials_notify_members
  after insert on public.lms_materials
  for each row execute function public.lms_notify_course_members();

drop trigger if exists trg_lms_announcements_notify_members on public.lms_announcements;
create trigger trg_lms_announcements_notify_members
  after insert on public.lms_announcements
  for each row execute function public.lms_notify_course_members();

drop trigger if exists trg_lms_activities_notify_members on public.lms_activities;
create trigger trg_lms_activities_notify_members
  after insert on public.lms_activities
  for each row execute function public.lms_notify_course_members();

drop trigger if exists trg_lms_courses_guard_create on public.lms_courses;
create trigger trg_lms_courses_guard_create
  before insert on public.lms_courses
  for each row execute function public.lms_guard_course_create();

drop trigger if exists trg_lms_courses_updated_at on public.lms_courses;
create trigger trg_lms_courses_updated_at
  before update on public.lms_courses
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_lessons_updated_at on public.lms_lessons;
create trigger trg_lms_lessons_updated_at
  before update on public.lms_lessons
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_progress_updated_at on public.lms_progress;
create trigger trg_lms_progress_updated_at
  before update on public.lms_progress
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_profiles_updated_at on public.lms_profiles;
create trigger trg_lms_profiles_updated_at
  before update on public.lms_profiles
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_profiles_guard_role on public.lms_profiles;
create trigger trg_lms_profiles_guard_role
  before update on public.lms_profiles
  for each row execute function public.lms_protect_profile_role();

drop trigger if exists trg_lms_subjects_updated_at on public.lms_subjects;
create trigger trg_lms_subjects_updated_at
  before update on public.lms_subjects
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_materials_updated_at on public.lms_materials;
create trigger trg_lms_materials_updated_at
  before update on public.lms_materials
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_announcements_updated_at on public.lms_announcements;
create trigger trg_lms_announcements_updated_at
  before update on public.lms_announcements
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_calendar_events_updated_at on public.lms_calendar_events;
create trigger trg_lms_calendar_events_updated_at
  before update on public.lms_calendar_events
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_activities_updated_at on public.lms_activities;
create trigger trg_lms_activities_updated_at
  before update on public.lms_activities
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_submissions_updated_at on public.lms_submissions;
create trigger trg_lms_submissions_updated_at
  before update on public.lms_submissions
  for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_submissions_guard_fields on public.lms_submissions;
create trigger trg_lms_submissions_guard_fields
  before insert or update on public.lms_submissions
  for each row execute function public.lms_guard_submission_fields();

create index if not exists lms_courses_instructor_idx
  on public.lms_courses (instructor_id);
create index if not exists lms_courses_published_idx
  on public.lms_courses (is_published);
create index if not exists lms_courses_university_year_semester_idx
  on public.lms_courses (university, year_level, semester);
create index if not exists lms_courses_department_program_idx
  on public.lms_courses (department, program);

create index if not exists lms_enrollments_course_student_idx
  on public.lms_enrollments (course_id, student_id);
create index if not exists lms_enrollments_student_course_idx
  on public.lms_enrollments (student_id, course_id);
create index if not exists lms_lessons_course_position_idx
  on public.lms_lessons (course_id, position);
create index if not exists lms_progress_student_lesson_idx
  on public.lms_progress (student_id, lesson_id);

create index if not exists lms_profiles_role_idx
  on public.lms_profiles (role);
create index if not exists lms_profiles_university_idx
  on public.lms_profiles (university);

create index if not exists lms_subjects_course_position_idx
  on public.lms_subjects (course_id, position);
drop index if exists public.lms_subjects_course_code_uidx;
create unique index lms_subjects_course_code_uidx
  on public.lms_subjects (course_id, code)
  where code is not null and length(btrim(code)) > 0;

create index if not exists lms_materials_course_personal_idx
  on public.lms_materials (course_id, is_personal);
create index if not exists lms_materials_subject_idx
  on public.lms_materials (subject_id);
create index if not exists lms_materials_uploader_idx
  on public.lms_materials (uploaded_by);
create index if not exists lms_materials_content_search_idx
  on public.lms_materials using gin (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(content_text, ''))
  );
create unique index if not exists lms_materials_storage_path_uidx
  on public.lms_materials (storage_path)
  where storage_path is not null;

create index if not exists lms_bookmarks_user_created_idx
  on public.lms_bookmarks (user_id, created_at desc);
create unique index if not exists lms_bookmarks_user_course_uidx
  on public.lms_bookmarks (user_id, course_id)
  where course_id is not null;
create unique index if not exists lms_bookmarks_user_lesson_uidx
  on public.lms_bookmarks (user_id, lesson_id)
  where lesson_id is not null;
create unique index if not exists lms_bookmarks_user_subject_uidx
  on public.lms_bookmarks (user_id, subject_id)
  where subject_id is not null;
create unique index if not exists lms_bookmarks_user_material_uidx
  on public.lms_bookmarks (user_id, material_id)
  where material_id is not null;

create index if not exists lms_announcements_course_published_created_idx
  on public.lms_announcements (course_id, is_published, created_at desc);
create index if not exists lms_calendar_events_course_start_idx
  on public.lms_calendar_events (course_id, starts_at);
create index if not exists lms_notifications_user_read_created_idx
  on public.lms_notifications (user_id, is_read, created_at desc);
create index if not exists lms_notifications_course_idx
  on public.lms_notifications (course_id);
create index if not exists lms_activities_course_due_idx
  on public.lms_activities (course_id, due_at);
create index if not exists lms_activities_course_published_idx
  on public.lms_activities (course_id, is_published);
create index if not exists lms_submissions_activity_status_idx
  on public.lms_submissions (activity_id, status);
create index if not exists lms_submissions_student_created_idx
  on public.lms_submissions (student_id, created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lms-materials',
  'lms-materials',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/markdown',
    'text/csv',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'video/mp4',
    'video/webm',
    'application/zip'
  ]::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage object paths must be <course_id>/<uploader_id>/official|personal/<filename>.
-- Enrolled students can read official objects only; personal objects remain uploader-only.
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
        and (
          public.lms_is_admin()
          or public.lms_is_course_instructor(public.lms_storage_course_id(name))
        )
      )
      or (
        (storage.foldername(name))[3] = 'personal'
        and (
          public.lms_is_admin()
          or public.lms_is_course_instructor(public.lms_storage_course_id(name))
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
      public.lms_is_admin()
      or (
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
      public.lms_is_admin()
      or (
        (storage.foldername(name))[3] = 'personal'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
      or (
        (storage.foldername(name))[3] = 'official'
        and public.lms_is_course_instructor(public.lms_storage_course_id(name))
      )
    )
  );

commit;
