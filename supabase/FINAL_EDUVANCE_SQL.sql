-- ============================================================================
-- EduVance Complete Production Schema, Privacy, Security & RPC Setup
-- Safe to run standalone in Supabase Dashboard -> SQL Editor on BOTH a fresh
-- database and an existing database (preserves all existing subjects, lessons,
-- enrollments, materials, activities, submissions, and student profiles).
-- ============================================================================

begin;

-- Drop pre-existing custom triggers on public.lms_* tables before schema evolution
-- and backfill updates so stale trigger versions never block migration; Section 3
-- recreates all triggers cleanly.
do $pre_cleanup_triggers$
declare
  r record;
begin
  for r in
    select t.tgname, n.nspname, c.relname
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal
      and n.nspname = 'public'
      and c.relname like 'lms\_%' escape '\'
  loop
    execute format('drop trigger if exists %I on %I.%I', r.tgname, r.nspname, r.relname);
  end loop;
end $pre_cleanup_triggers$;

-- ============================================================================
-- 1. CORE TABLES & SCHEMA EVOLUTION (NON-DESTRUCTIVE)
-- ============================================================================

create table if not exists public.lms_courses (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  category text,
  level text,
  university text,
  department text,
  program text,
  year_level text,
  semester text,
  join_code text,
  is_published boolean not null default false,
  is_catalog boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lms_courses
  add column if not exists description text,
  add column if not exists category text,
  add column if not exists level text,
  add column if not exists university text,
  add column if not exists department text,
  add column if not exists program text,
  add column if not exists year_level text,
  add column if not exists semester text,
  add column if not exists join_code text,
  add column if not exists is_published boolean not null default false,
  add column if not exists is_catalog boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_courses
set title = 'Untitled Subject'
where title is null or length(btrim(title)) = 0;

-- Preserve genuine preconfigured catalog courses while isolating student personal subjects
update public.lms_courses
set is_catalog = true
where is_published = true
  and coalesce(join_code, '') !~ '^EDU[A-Z0-9]{7}$'
  and is_catalog = false;

update public.lms_courses
set is_published = false,
    is_catalog = false
where coalesce(join_code, '') ~ '^EDU[A-Z0-9]{7}$';

update public.lms_courses
set join_code = upper(substr(md5(gen_random_uuid()::text), 1, 8))
where join_code is null
  or length(btrim(join_code)) = 0
  or join_code !~ '^[A-Za-z0-9]{8,16}$';

update public.lms_courses
set join_code = upper(btrim(join_code))
where join_code is distinct from upper(btrim(join_code));

alter table public.lms_courses
  alter column join_code set default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  alter column join_code set not null;

alter table public.lms_courses
  drop constraint if exists lms_courses_join_code_format_check,
  drop constraint if exists lms_courses_title_not_empty_check;
alter table public.lms_courses
  add constraint lms_courses_join_code_format_check
    check (join_code ~ '^[A-Z0-9]{8,16}$' and join_code = upper(join_code)),
  add constraint lms_courses_title_not_empty_check
    check (length(btrim(title)) > 0);

with dup_join_codes as (
  select id,
         row_number() over (partition by join_code order by created_at asc, id asc) as rn
  from public.lms_courses
)
update public.lms_courses c
set join_code = upper(substr(md5(gen_random_uuid()::text || c.id::text), 1, 8))
from dup_join_codes d
where c.id = d.id and d.rn > 1;

create unique index if not exists lms_courses_join_code_uidx
  on public.lms_courses (join_code);

create table if not exists public.lms_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (course_id, student_id)
);

create table if not exists public.lms_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  title text not null,
  content text,
  position integer not null default 1,
  is_preview boolean not null default false,
  duration_minutes integer,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lms_lessons
  add column if not exists content text,
  add column if not exists position integer not null default 1,
  add column if not exists is_preview boolean not null default false,
  add column if not exists duration_minutes integer,
  add column if not exists version integer not null default 1,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_lessons
set title = 'Untitled Lesson'
where title is null or length(btrim(title)) = 0;

update public.lms_lessons
set position = 1
where position is null or position < 1;

alter table public.lms_lessons
  drop constraint if exists lms_lessons_title_not_empty_check;
alter table public.lms_lessons
  add constraint lms_lessons_title_not_empty_check
  check (length(btrim(title)) > 0);

create table if not exists public.lms_progress (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lms_lessons(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  completed boolean not null default false,
  completed_at timestamptz,
  verified boolean not null default false,
  verified_via text not null default 'self_study',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, lesson_id)
);

alter table public.lms_progress
  add column if not exists completed boolean not null default false,
  add column if not exists completed_at timestamptz,
  add column if not exists verified boolean not null default false,
  add column if not exists verified_via text not null default 'self_study',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_progress
set completed_at = coalesce(completed_at, now())
where completed = true and completed_at is null;

create table if not exists public.lms_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'student'
    check (role in ('student', 'instructor', 'admin')),
  full_name text,
  university text,
  department text,
  program text,
  year_level text,
  semester text,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lms_profiles
  add column if not exists email text,
  add column if not exists full_name text,
  add column if not exists university text,
  add column if not exists department text,
  add column if not exists program text,
  add column if not exists year_level text,
  add column if not exists semester text,
  add column if not exists last_active_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Backfill email from auth.users and normalize legacy roles to 'student'
update public.lms_profiles p
set email = u.email
from auth.users u
where p.id = u.id
  and (p.email is null or p.email is distinct from u.email);

update public.lms_profiles
set role = 'student'
where role is distinct from 'student';

insert into public.lms_profiles (id, email, role)
select u.id, u.email, 'student'
from auth.users u
where not exists (
  select 1 from public.lms_profiles p where p.id = u.id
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

alter table public.lms_subjects
  add column if not exists code text,
  add column if not exists description text,
  add column if not exists year_level text,
  add column if not exists semester text,
  add column if not exists position integer not null default 0,
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists is_personal boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_subjects
set title = 'Untitled Module'
where title is null or length(btrim(title)) = 0;

update public.lms_subjects
set position = 0
where position is null or position < 0;

-- Ensure composite unique constraint exists on existing installations
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lms_subjects'::regclass
      and conname = 'lms_subjects_id_course_key'
  ) then
    alter table public.lms_subjects
      add constraint lms_subjects_id_course_key unique (id, course_id);
  end if;
end $$;

-- Clear duplicate non-empty codes within the same course before creating unique index
with ranked_codes as (
  select id,
         row_number() over (partition by course_id, code order by created_at asc, id asc) as rn
  from public.lms_subjects
  where code is not null and length(btrim(code)) > 0
)
update public.lms_subjects s
set code = null
from ranked_codes r
where s.id = r.id and r.rn > 1;

drop index if exists public.lms_subjects_course_code_uidx;
create unique index if not exists lms_subjects_course_code_uidx
  on public.lms_subjects (course_id, code)
  where code is not null and length(btrim(code)) > 0;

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
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lms_materials_subject_course_fkey
    foreign key (subject_id, course_id)
    references public.lms_subjects(id, course_id)
    on delete cascade
);

alter table public.lms_materials
  add column if not exists subject_id uuid,
  add column if not exists description text,
  add column if not exists content_text text,
  add column if not exists material_type text not null default 'document',
  add column if not exists storage_path text,
  add column if not exists external_url text,
  add column if not exists is_personal boolean not null default false,
  add column if not exists version integer not null default 1,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_materials
set title = 'Untitled Material'
where title is null or length(btrim(title)) = 0;

update public.lms_materials
set material_type = 'document'
where material_type is null or length(btrim(material_type)) = 0;

update public.lms_materials m
set subject_id = null
where m.subject_id is not null
  and not exists (
    select 1 from public.lms_subjects s
    where s.id = m.subject_id and s.course_id = m.course_id
  );

alter table public.lms_materials
  drop constraint if exists lms_materials_title_not_empty_check;
alter table public.lms_materials
  add constraint lms_materials_title_not_empty_check
  check (length(btrim(title)) > 0);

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

alter table public.lms_bookmarks
  add column if not exists course_id uuid references public.lms_courses(id) on delete cascade,
  add column if not exists lesson_id uuid references public.lms_lessons(id) on delete cascade,
  add column if not exists subject_id uuid references public.lms_subjects(id) on delete cascade,
  add column if not exists material_id uuid references public.lms_materials(id) on delete cascade,
  add column if not exists created_at timestamptz not null default now();

-- Sanitize invalid/duplicate bookmarks before creating unique indexes
delete from public.lms_bookmarks
where (course_id is not null)::integer
  + (lesson_id is not null)::integer
  + (subject_id is not null)::integer
  + (material_id is not null)::integer <> 1;

with dups as (
  select id,
         row_number() over (partition by user_id, course_id order by created_at desc, id desc) as rn
  from public.lms_bookmarks where course_id is not null
)
delete from public.lms_bookmarks b using dups d where b.id = d.id and d.rn > 1;

with dups as (
  select id,
         row_number() over (partition by user_id, lesson_id order by created_at desc, id desc) as rn
  from public.lms_bookmarks where lesson_id is not null
)
delete from public.lms_bookmarks b using dups d where b.id = d.id and d.rn > 1;

with dups as (
  select id,
         row_number() over (partition by user_id, subject_id order by created_at desc, id desc) as rn
  from public.lms_bookmarks where subject_id is not null
)
delete from public.lms_bookmarks b using dups d where b.id = d.id and d.rn > 1;

with dups as (
  select id,
         row_number() over (partition by user_id, material_id order by created_at desc, id desc) as rn
  from public.lms_bookmarks where material_id is not null
)
delete from public.lms_bookmarks b using dups d where b.id = d.id and d.rn > 1;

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

alter table public.lms_announcements
  add column if not exists is_published boolean not null default true,
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_announcements
set title = coalesce(nullif(btrim(title), ''), 'Untitled Note'),
    content = coalesce(nullif(btrim(content), ''), 'No details')
where title is null or length(btrim(title)) = 0
   or content is null or length(btrim(content)) = 0;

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
  constraint lms_calendar_events_time_range_check check (ends_at is null or ends_at >= starts_at),
  constraint lms_calendar_events_owner_check check ((course_id is not null)::integer + (user_id is not null)::integer = 1)
);

alter table public.lms_calendar_events
  add column if not exists event_type text not null default 'event',
  add column if not exists location text,
  add column if not exists is_published boolean not null default true,
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_calendar_events
set title = 'Untitled Event'
where title is null or length(btrim(title)) = 0;

update public.lms_calendar_events
set event_type = 'event'
where event_type is null or event_type not in ('class', 'assignment', 'exam', 'event', 'other');

update public.lms_calendar_events
set ends_at = null
where ends_at is not null and ends_at < starts_at;

update public.lms_calendar_events
set user_id = null
where course_id is not null and user_id is not null;

delete from public.lms_calendar_events
where course_id is null and user_id is null;

create table if not exists public.lms_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.lms_courses(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info',
  is_read boolean not null default false,
  read_at timestamptz,
  dedupe_key text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.lms_notifications
  add column if not exists course_id uuid references public.lms_courses(id) on delete cascade,
  add column if not exists type text not null default 'info',
  add column if not exists is_read boolean not null default false,
  add column if not exists read_at timestamptz,
  add column if not exists dedupe_key text,
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

update public.lms_notifications
set is_read = true
where read_at is not null and is_read = false;

with dup_notifs as (
  select id,
         row_number() over (partition by user_id, dedupe_key order by created_at desc, id desc) as rn
  from public.lms_notifications
  where dedupe_key is not null
)
delete from public.lms_notifications n using dup_notifs d where n.id = d.id and d.rn > 1;

create unique index if not exists lms_notifications_user_dedupe_uidx
  on public.lms_notifications (user_id, dedupe_key)
  where dedupe_key is not null;

create table if not exists public.lms_activities (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  subject_id uuid,
  title text not null,
  description text,
  activity_type text not null default 'assignment',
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

alter table public.lms_activities
  add column if not exists subject_id uuid,
  add column if not exists description text,
  add column if not exists activity_type text not null default 'assignment',
  add column if not exists due_at timestamptz,
  add column if not exists max_points numeric(12, 2),
  add column if not exists is_published boolean not null default true,
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_activities
set title = 'Untitled Assignment'
where title is null or length(btrim(title)) = 0;

update public.lms_activities
set activity_type = case
  when lower(btrim(coalesce(activity_type, ''))) in ('assignment', 'quiz', 'project', 'exam', 'lab', 'reading', 'discussion', 'other')
    then lower(btrim(activity_type))
  else 'assignment'
end;

update public.lms_activities
set max_points = 100
where max_points is not null and max_points < 0;

update public.lms_activities a
set subject_id = null
where a.subject_id is not null
  and not exists (
    select 1 from public.lms_subjects s
    where s.id = a.subject_id and s.course_id = a.course_id
  );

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
  drop constraint if exists lms_activities_title_not_empty_check;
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
  ),
  add constraint lms_activities_title_not_empty_check
  check (length(btrim(title)) > 0);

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

alter table public.lms_submissions
  add column if not exists attachment_path text,
  add column if not exists status text not null default 'draft',
  add column if not exists submitted_at timestamptz,
  add column if not exists grade numeric(12, 2),
  add column if not exists feedback text,
  add column if not exists graded_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.lms_submissions
set status = 'submitted'
where status is null or status not in ('draft', 'submitted', 'returned', 'graded');

update public.lms_submissions
set grade = null
where grade is not null and grade < 0;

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

create table if not exists public.lms_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.lms_courses(id) on delete cascade,
  material_id uuid references public.lms_materials(id) on delete set null,
  lesson_id uuid references public.lms_lessons(id) on delete set null,
  issue_category text not null check (issue_category in ('incorrect_material', 'broken_link', 'outdated_content', 'other')),
  description text not null check (length(btrim(description)) >= 10),
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved')),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 2. SECURITY HELPER FUNCTIONS (ORDERED WITHOUT FORWARD REFERENCES)
-- ============================================================================

create or replace function public.lms_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(current_setting('role', true), '') = 'service_role';
$$;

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

create or replace function public.lms_can_access_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.lms_is_admin()
    or public.lms_is_course_instructor(p_course_id)
    or public.lms_is_enrolled(p_course_id);
$$;

create or replace function public.lms_storage_course_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $function$
  select case
    when (storage.foldername(ltrim(coalesce(p_name, ''), '/')))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then (storage.foldername(ltrim(coalesce(p_name, ''), '/')))[1]::uuid
    else null
  end;
$function$;

revoke all on function public.lms_is_admin() from public;
revoke all on function public.lms_is_enrolled(uuid) from public;
revoke all on function public.lms_is_course_instructor(uuid) from public;
revoke all on function public.lms_can_access_course(uuid) from public;
revoke all on function public.lms_storage_course_id(text) from public;

grant execute on function public.lms_is_admin() to authenticated;
grant execute on function public.lms_is_enrolled(uuid) to authenticated;
grant execute on function public.lms_is_course_instructor(uuid) to authenticated;
grant execute on function public.lms_can_access_course(uuid) to authenticated;
grant execute on function public.lms_storage_course_id(text) to authenticated;

-- ============================================================================
-- 3. TRIGGER FUNCTIONS & TRIGGERS
-- ============================================================================

create or replace function public.lms_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at := now();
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
    if auth.uid() is not null then
      if new.is_catalog is distinct from old.is_catalog then
        raise exception 'Catalog visibility cannot be modified by students';
      end if;
      if old.is_catalog = false then
        new.is_published := false;
      end if;
    end if;
  elsif tg_table_name = 'lms_lessons' then
    if new.course_id is distinct from old.course_id then
      raise exception 'Lessons cannot be moved between courses';
    end if;
  elsif tg_table_name = 'lms_enrollments' then
    if new.course_id is distinct from old.course_id or new.student_id is distinct from old.student_id then
      raise exception 'Enrollment identity cannot be changed';
    end if;
  elsif tg_table_name = 'lms_progress' then
    if new.lesson_id is distinct from old.lesson_id or new.student_id is distinct from old.student_id then
      raise exception 'Progress identity cannot be changed';
    end if;
  elsif tg_table_name = 'lms_subjects' then
    if new.course_id is distinct from old.course_id or new.created_by is distinct from old.created_by then
      raise exception 'Module course and owner cannot be changed';
    end if;
  elsif tg_table_name = 'lms_materials' then
    if new.course_id is distinct from old.course_id or new.uploaded_by is distinct from old.uploaded_by then
      raise exception 'Material course and uploader cannot be changed';
    end if;
  elsif tg_table_name = 'lms_bookmarks' then
    if new.user_id is distinct from old.user_id then
      raise exception 'Bookmark owner cannot be changed';
    end if;
  elsif tg_table_name = 'lms_announcements' then
    if new.course_id is distinct from old.course_id or new.created_by is distinct from old.created_by then
      raise exception 'Study note course and owner cannot be changed';
    end if;
  elsif tg_table_name = 'lms_calendar_events' then
    if new.course_id is distinct from old.course_id or new.user_id is distinct from old.user_id or new.created_by is distinct from old.created_by then
      raise exception 'Calendar event owner cannot be changed';
    end if;
  elsif tg_table_name = 'lms_activities' then
    if new.course_id is distinct from old.course_id or new.created_by is distinct from old.created_by then
      raise exception 'Assignment course and owner cannot be changed';
    end if;
  elsif tg_table_name = 'lms_submissions' then
    if new.activity_id is distinct from old.activity_id or new.student_id is distinct from old.student_id then
      raise exception 'Submission identity cannot be changed';
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.lms_protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce(current_setting('role', true), '');
begin
  if auth.uid() is null and v_role in ('postgres', 'service_role', 'supabase_admin') then
    new.role := 'student';
    return new;
  end if;

  if tg_op = 'INSERT' then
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

drop trigger if exists trg_lms_profiles_guard_role on public.lms_profiles;
drop trigger if exists trg_lms_profiles_protect_role on public.lms_profiles;
create trigger trg_lms_profiles_protect_role
  before insert or update on public.lms_profiles
  for each row execute function public.lms_protect_profile_role();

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
    id, email, role, full_name, university, program, year_level, semester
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

do $auth_triggers$
begin
  drop trigger if exists on_auth_user_created_lms_profile on auth.users;
  create trigger on_auth_user_created_lms_profile
    after insert on auth.users
    for each row execute function public.lms_handle_new_user();

  drop trigger if exists on_auth_user_updated_lms_email on auth.users;
  create trigger on_auth_user_updated_lms_email
    after update of email on auth.users
    for each row execute function public.lms_sync_user_email();
exception
  when insufficient_privilege then
    raise notice 'Skipped auth.users trigger setup (non-owner role). Client-side profile bootstrap handles new signups cleanly.';
end;
$auth_triggers$;

create or replace function public.lms_guard_course_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null then
    if new.instructor_id is distinct from auth.uid() then
      raise exception 'You can only create subjects for your own workspace';
    end if;
    -- Student-created personal subjects are strictly private and never appear in shared catalog
    new.is_catalog := false;
    new.is_published := false;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lms_courses_guard_create on public.lms_courses;
create trigger trg_lms_courses_guard_create
  before insert on public.lms_courses
  for each row execute function public.lms_guard_course_create();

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

insert into public.lms_enrollments (course_id, student_id)
select c.id, c.instructor_id
from public.lms_courses c
join public.lms_profiles p on p.id = c.instructor_id
on conflict (course_id, student_id) do nothing;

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
    raise exception 'Referenced assignment does not exist';
  end if;

  if auth.uid() is null and v_role in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if v_bypass <> 'on' then
    if tg_op = 'INSERT' then
      if new.grade is not null or new.graded_at is not null or new.feedback is not null or new.status = 'graded' then
        raise exception 'Assignment scores and review feedback cannot be set directly by students';
      end if;
      new.status := 'submitted';
    elsif tg_op = 'UPDATE' then
      if new.grade is distinct from old.grade
        or new.graded_at is distinct from old.graded_at
        or new.feedback is distinct from old.feedback
        or (new.status = 'graded' and old.status is distinct from 'graded') then
        raise exception 'Verified scores and feedback cannot be modified by students';
      end if;
      if old.status is distinct from 'graded' and new.status not in ('draft', 'submitted', 'returned') then
        new.status := 'submitted';
      end if;
    end if;
  end if;

  if new.status in ('submitted', 'returned') and new.submitted_at is null then
    new.submitted_at = current_timestamp;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_lms_submissions_guard_fields on public.lms_submissions;
create trigger trg_lms_submissions_guard_fields
  before insert or update on public.lms_submissions
  for each row execute function public.lms_guard_submission_fields();

create or replace function public.lms_guard_material_storage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_path text;
  v_folders text[];
begin
  if new.storage_path is null or length(btrim(new.storage_path)) = 0 then
    new.storage_path := null;
    return new;
  end if;

  v_path := ltrim(btrim(new.storage_path), '/');
  new.storage_path := v_path;

  -- On UPDATE, skip re-validating storage.objects if path has not changed
  if tg_op = 'UPDATE' and v_path = ltrim(coalesce(old.storage_path, ''), '/') then
    return new;
  end if;

  v_folders := storage.foldername(v_path);

  if array_length(v_folders, 1) is distinct from 3 then
    raise exception 'Invalid material storage path';
  end if;

  if public.lms_storage_course_id(v_path) is distinct from new.course_id
    or v_folders[2] is distinct from new.uploaded_by::text
    or v_folders[3] is distinct from (case when new.is_personal then 'personal' else 'official' end) then
    raise exception 'Material storage path does not match its subject, uploader, and visibility';
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'lms-materials'
      and ltrim(o.name, '/') = v_path
  ) then
    raise exception 'Upload the file before saving its material record';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_lms_materials_guard_storage on public.lms_materials;
create trigger trg_lms_materials_guard_storage
  before insert or update on public.lms_materials
  for each row execute function public.lms_guard_material_storage();

create or replace function public.lms_bump_material_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.title, new.description, new.external_url, new.storage_path)
    is distinct from (old.title, old.description, old.external_url, old.storage_path) then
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
  v_course_title text;
begin
  select c.title into v_course_title from public.lms_courses c where c.id = new.course_id;
  v_course_title := coalesce(nullif(btrim(v_course_title), ''), 'Subject');

  if tg_table_name = 'lms_announcements' then
    if not new.is_published then return new; end if;
    v_title := new.title;
    v_message := v_course_title || ' · New study note: ' || new.title;
    v_type := 'announcement';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_activities' then
    if not new.is_published then return new; end if;
    v_title := new.title;
    v_message := v_course_title || ' · New assignment: ' || new.title || case when new.due_at is not null then ' · Due ' || to_char(new.due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' else '' end;
    v_type := 'activity';
    v_actor := new.created_by;
  elsif tg_table_name = 'lms_materials' then
    if new.is_personal then return new; end if;
    v_title := new.title;
    v_message := v_course_title || ' · New study material: ' || new.title;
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

-- Updated-at & identity triggers
drop trigger if exists trg_lms_courses_updated_at on public.lms_courses;
create trigger trg_lms_courses_updated_at before update on public.lms_courses for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_profiles_updated_at on public.lms_profiles;
create trigger trg_lms_profiles_updated_at before update on public.lms_profiles for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_subjects_updated_at on public.lms_subjects;
create trigger trg_lms_subjects_updated_at before update on public.lms_subjects for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_materials_updated_at on public.lms_materials;
create trigger trg_lms_materials_updated_at before update on public.lms_materials for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_announcements_updated_at on public.lms_announcements;
create trigger trg_lms_announcements_updated_at before update on public.lms_announcements for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_calendar_events_updated_at on public.lms_calendar_events;
create trigger trg_lms_calendar_events_updated_at before update on public.lms_calendar_events for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_activities_updated_at on public.lms_activities;
create trigger trg_lms_activities_updated_at before update on public.lms_activities for each row execute function public.lms_set_updated_at();
drop trigger if exists trg_lms_submissions_updated_at on public.lms_submissions;
create trigger trg_lms_submissions_updated_at before update on public.lms_submissions for each row execute function public.lms_set_updated_at();

drop trigger if exists trg_lms_courses_guard_identity on public.lms_courses;
create trigger trg_lms_courses_guard_identity before update on public.lms_courses for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_lessons_guard_identity on public.lms_lessons;
create trigger trg_lms_lessons_guard_identity before update on public.lms_lessons for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_enrollments_guard_identity on public.lms_enrollments;
create trigger trg_lms_enrollments_guard_identity before update on public.lms_enrollments for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_progress_guard_identity on public.lms_progress;
create trigger trg_lms_progress_guard_identity before update on public.lms_progress for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_subjects_guard_identity on public.lms_subjects;
create trigger trg_lms_subjects_guard_identity before update on public.lms_subjects for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_materials_guard_identity on public.lms_materials;
create trigger trg_lms_materials_guard_identity before update on public.lms_materials for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_bookmarks_guard_identity on public.lms_bookmarks;
create trigger trg_lms_bookmarks_guard_identity before update on public.lms_bookmarks for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_announcements_guard_identity on public.lms_announcements;
create trigger trg_lms_announcements_guard_identity before update on public.lms_announcements for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_calendar_events_guard_identity on public.lms_calendar_events;
create trigger trg_lms_calendar_events_guard_identity before update on public.lms_calendar_events for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_activities_guard_identity on public.lms_activities;
create trigger trg_lms_activities_guard_identity before update on public.lms_activities for each row execute function public.lms_prevent_identity_change();
drop trigger if exists trg_lms_submissions_guard_identity on public.lms_submissions;
create trigger trg_lms_submissions_guard_identity before update on public.lms_submissions for each row execute function public.lms_prevent_identity_change();

-- ============================================================================
-- 4. ROW LEVEL SECURITY & PRIVILEGE HARDENING (EVERY TABLE)
-- ============================================================================

alter table public.lms_courses enable row level security;
alter table public.lms_enrollments enable row level security;
alter table public.lms_lessons enable row level security;
alter table public.lms_progress enable row level security;
alter table public.lms_profiles enable row level security;
alter table public.lms_subjects enable row level security;
alter table public.lms_materials enable row level security;
alter table public.lms_material_versions enable row level security;
alter table public.lms_bookmarks enable row level security;
alter table public.lms_announcements enable row level security;
alter table public.lms_calendar_events enable row level security;
alter table public.lms_notifications enable row level security;
alter table public.lms_activities enable row level security;
alter table public.lms_submissions enable row level security;
alter table public.lms_activity_logs enable row level security;
alter table public.lms_content_reports enable row level security;

revoke all on table
  public.lms_courses, public.lms_enrollments, public.lms_lessons,
  public.lms_progress, public.lms_profiles, public.lms_subjects,
  public.lms_materials, public.lms_material_versions, public.lms_bookmarks,
  public.lms_announcements, public.lms_calendar_events, public.lms_notifications,
  public.lms_activities, public.lms_submissions, public.lms_activity_logs,
  public.lms_content_reports
  from anon, authenticated, public;

grant select on public.lms_profiles to authenticated;
grant insert (id, email, role, full_name, university, department, program, year_level, semester) on public.lms_profiles to authenticated;
grant update (full_name, university, department, program, year_level, semester, last_active_at) on public.lms_profiles to authenticated;

grant select, insert, update, delete on public.lms_courses to authenticated;
grant select, delete on public.lms_enrollments to authenticated;
grant select, insert, update, delete on public.lms_lessons to authenticated;

grant select, delete on public.lms_progress to authenticated;
grant insert (lesson_id, student_id, completed, completed_at) on public.lms_progress to authenticated;
grant update (completed, completed_at) on public.lms_progress to authenticated;

grant select, insert, update, delete on public.lms_subjects to authenticated;
grant select, insert, update, delete on public.lms_materials to authenticated;
grant select on public.lms_material_versions to authenticated;
grant select, insert, update, delete on public.lms_bookmarks to authenticated;
grant select, insert, update, delete on public.lms_announcements to authenticated;
grant select, insert, update, delete on public.lms_calendar_events to authenticated;

grant select, delete on public.lms_notifications to authenticated;
grant update (is_read, read_at) on public.lms_notifications to authenticated;

grant select, insert, update, delete on public.lms_activities to authenticated;

grant select, insert, delete on public.lms_submissions to authenticated;
grant update (content, attachment_path, status, submitted_at) on public.lms_submissions to authenticated;

grant select, insert on public.lms_activity_logs to authenticated;
grant select on public.lms_content_reports to authenticated;
grant insert (reporter_id, course_id, material_id, lesson_id, issue_category, description) on public.lms_content_reports to authenticated;

-- Drop legacy/duplicate policies before recreating clean ones
do $cleanup_policies$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename like 'lms\_%' escape '\'
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $cleanup_policies$;

-- Profiles
create policy lms_profiles_select_own on public.lms_profiles for select to authenticated using (id = auth.uid());
create policy lms_profiles_insert_own on public.lms_profiles for insert to authenticated with check (id = auth.uid() and coalesce(role, 'student') = 'student');
create policy lms_profiles_update_own on public.lms_profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and role = 'student');

-- Courses (strictly private to creator + enrolled students)
create policy lms_courses_select_private on public.lms_courses for select to authenticated using (public.lms_is_admin() or instructor_id = auth.uid() or public.lms_is_enrolled(lms_courses.id));
create policy lms_courses_insert_student_owner on public.lms_courses for insert to authenticated with check (instructor_id = auth.uid() and is_catalog = false);
create policy lms_courses_update_student_owner on public.lms_courses for update to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid() and is_catalog = false);
create policy lms_courses_delete_student_owner on public.lms_courses for delete to authenticated using (instructor_id = auth.uid());

-- Enrollments
create policy lms_enrollments_select_own on public.lms_enrollments for select to authenticated using (student_id = auth.uid() or public.lms_is_admin());
create policy lms_enrollments_insert_service_only on public.lms_enrollments for insert to authenticated with check (public.lms_is_admin());
create policy lms_enrollments_delete_own on public.lms_enrollments for delete to authenticated using (student_id = auth.uid() or public.lms_is_admin());

-- Lessons
create policy lms_lessons_select_authorized on public.lms_lessons for select to authenticated using (public.lms_can_access_course(course_id));
create policy lms_lessons_insert_student_owner on public.lms_lessons for insert to authenticated with check (public.lms_is_course_instructor(course_id));
create policy lms_lessons_update_student_owner on public.lms_lessons for update to authenticated using (public.lms_is_course_instructor(course_id)) with check (public.lms_is_course_instructor(course_id));
create policy lms_lessons_delete_student_owner on public.lms_lessons for delete to authenticated using (public.lms_is_course_instructor(course_id));

-- Progress
create policy lms_progress_select_authorized on public.lms_progress for select to authenticated using (student_id = auth.uid() or public.lms_is_admin());
create policy lms_progress_insert_own on public.lms_progress for insert to authenticated with check (student_id = auth.uid() and exists (select 1 from public.lms_lessons l where l.id = lesson_id and public.lms_can_access_course(l.course_id)));
create policy lms_progress_update_own on public.lms_progress for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy lms_progress_delete_own on public.lms_progress for delete to authenticated using (student_id = auth.uid() or public.lms_is_admin());

-- Subjects / Topic Modules
create policy lms_subjects_select_authorized on public.lms_subjects for select to authenticated using ((is_personal and created_by = auth.uid()) or public.lms_is_course_instructor(course_id) or (not is_personal and public.lms_is_enrolled(course_id)));
create policy lms_subjects_insert_authorized on public.lms_subjects for insert to authenticated with check (created_by = auth.uid() and (public.lms_is_course_instructor(course_id) or (is_personal and public.lms_is_enrolled(course_id))));
create policy lms_subjects_update_authorized on public.lms_subjects for update to authenticated using ((is_personal and created_by = auth.uid()) or public.lms_is_course_instructor(course_id)) with check ((is_personal and created_by = auth.uid()) or public.lms_is_course_instructor(course_id));
create policy lms_subjects_delete_authorized on public.lms_subjects for delete to authenticated using ((is_personal and created_by = auth.uid()) or public.lms_is_course_instructor(course_id));

-- Materials & Material Versions
create policy lms_materials_select_authorized on public.lms_materials for select to authenticated using ((is_personal and uploaded_by = auth.uid()) or public.lms_is_course_instructor(course_id) or (not is_personal and public.lms_is_enrolled(course_id)));
create policy lms_materials_insert_authorized on public.lms_materials for insert to authenticated with check (
  uploaded_by = auth.uid()
  and public.lms_can_access_course(course_id)
  and (is_personal or public.lms_is_course_instructor(course_id))
  and (
    subject_id is null
    or exists (
      select 1 from public.lms_subjects s
      where s.id = subject_id
        and s.course_id = lms_materials.course_id
        and (not s.is_personal or s.created_by = auth.uid() or public.lms_is_course_instructor(s.course_id))
    )
  )
);
create policy lms_materials_update_authorized on public.lms_materials for update to authenticated
using ((is_personal and uploaded_by = auth.uid()) or public.lms_is_course_instructor(course_id))
with check (
  ((is_personal and uploaded_by = auth.uid()) or public.lms_is_course_instructor(course_id))
  and (
    subject_id is null
    or exists (
      select 1 from public.lms_subjects s
      where s.id = subject_id
        and s.course_id = lms_materials.course_id
        and (not s.is_personal or s.created_by = auth.uid() or public.lms_is_course_instructor(s.course_id))
    )
  )
);
create policy lms_materials_delete_authorized on public.lms_materials for delete to authenticated using ((is_personal and uploaded_by = auth.uid()) or public.lms_is_course_instructor(course_id));
create policy lms_material_versions_select_authorized on public.lms_material_versions for select to authenticated using (public.lms_can_access_course(course_id));

-- Bookmarks
create policy lms_bookmarks_select_own on public.lms_bookmarks for select to authenticated using (user_id = auth.uid());
create policy lms_bookmarks_insert_own on public.lms_bookmarks for insert to authenticated with check (
  user_id = auth.uid()
  and (
    (course_id is not null and public.lms_can_access_course(course_id))
    or (lesson_id is not null and exists (select 1 from public.lms_lessons l where l.id = lesson_id and public.lms_can_access_course(l.course_id)))
    or (subject_id is not null and exists (select 1 from public.lms_subjects s where s.id = subject_id and public.lms_can_access_course(s.course_id)))
    or (material_id is not null and exists (select 1 from public.lms_materials m where m.id = material_id and public.lms_can_access_course(m.course_id)))
  )
);
create policy lms_bookmarks_update_own on public.lms_bookmarks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy lms_bookmarks_delete_own on public.lms_bookmarks for delete to authenticated using (user_id = auth.uid());

-- Announcements (Study Notes)
create policy lms_announcements_select_visible on public.lms_announcements for select to authenticated using (public.lms_is_course_instructor(course_id) or (is_published and public.lms_is_enrolled(course_id)));
create policy lms_announcements_insert_instructor on public.lms_announcements for insert to authenticated with check (created_by = auth.uid() and public.lms_is_course_instructor(course_id));
create policy lms_announcements_update_instructor on public.lms_announcements for update to authenticated using (public.lms_is_course_instructor(course_id)) with check (public.lms_is_course_instructor(course_id));
create policy lms_announcements_delete_instructor on public.lms_announcements for delete to authenticated using (public.lms_is_course_instructor(course_id));

-- Calendar Events
create policy lms_calendar_events_select_visible on public.lms_calendar_events for select to authenticated using (user_id = auth.uid() or (course_id is not null and (public.lms_is_course_instructor(course_id) or (is_published and public.lms_is_enrolled(course_id)))));
create policy lms_calendar_events_insert_instructor on public.lms_calendar_events for insert to authenticated with check (created_by = auth.uid() and ((user_id = auth.uid() and course_id is null) or (course_id is not null and public.lms_is_course_instructor(course_id))));
create policy lms_calendar_events_update_instructor on public.lms_calendar_events for update to authenticated using ((user_id = auth.uid() and course_id is null) or (course_id is not null and public.lms_is_course_instructor(course_id))) with check (created_by = auth.uid() and ((user_id = auth.uid() and course_id is null) or (course_id is not null and public.lms_is_course_instructor(course_id))));
create policy lms_calendar_events_delete_instructor on public.lms_calendar_events for delete to authenticated using ((user_id = auth.uid() and course_id is null) or (course_id is not null and public.lms_is_course_instructor(course_id)));

-- Notifications
create policy lms_notifications_select_own on public.lms_notifications for select to authenticated using (user_id = auth.uid());
create policy lms_notifications_insert_service_only on public.lms_notifications for insert to authenticated with check (public.lms_is_admin());
create policy lms_notifications_update_read_state on public.lms_notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy lms_notifications_delete_own on public.lms_notifications for delete to authenticated using (user_id = auth.uid());

-- Activities & Submissions
create policy lms_activities_select_visible on public.lms_activities for select to authenticated using (public.lms_is_course_instructor(course_id) or (is_published and public.lms_is_enrolled(course_id)));
create policy lms_activities_insert_instructor on public.lms_activities for insert to authenticated with check (created_by = auth.uid() and public.lms_is_course_instructor(course_id));
create policy lms_activities_update_instructor on public.lms_activities for update to authenticated using (public.lms_is_course_instructor(course_id)) with check (public.lms_is_course_instructor(course_id));
create policy lms_activities_delete_instructor on public.lms_activities for delete to authenticated using (public.lms_is_course_instructor(course_id));

create policy lms_submissions_select_authorized on public.lms_submissions for select to authenticated using (student_id = auth.uid());
create policy lms_submissions_insert_own on public.lms_submissions for insert to authenticated with check (student_id = auth.uid() and exists (select 1 from public.lms_activities a where a.id = activity_id and public.lms_can_access_course(a.course_id)));
create policy lms_submissions_update_authorized on public.lms_submissions for update to authenticated using (student_id = auth.uid() and exists (select 1 from public.lms_activities a where a.id = activity_id and public.lms_can_access_course(a.course_id))) with check (student_id = auth.uid() and status in ('draft', 'submitted', 'returned') and exists (select 1 from public.lms_activities a where a.id = activity_id and public.lms_can_access_course(a.course_id)));
create policy lms_submissions_delete_own on public.lms_submissions for delete to authenticated using (student_id = auth.uid());

-- Activity Logs
create policy lms_activity_logs_select on public.lms_activity_logs for select to authenticated using (actor_id = auth.uid());
create policy lms_activity_logs_insert on public.lms_activity_logs for insert to authenticated with check (actor_id = auth.uid());

-- Content Reports
create policy lms_content_reports_select_own on public.lms_content_reports for select to authenticated using (reporter_id = auth.uid() or public.lms_is_admin());
create policy lms_content_reports_insert_own on public.lms_content_reports for insert to authenticated with check (reporter_id = auth.uid() and public.lms_can_access_course(course_id));

-- ============================================================================
-- 5. RPCS (CATALOG ENROLLMENT, PROGRESS, REMINDERS, SEARCH)
-- ============================================================================

create or replace function public.lms_list_available_courses()
returns table (
  id uuid, title text, description text, category text, level text,
  university text, department text, program text, year_level text,
  semester text, lesson_count bigint, already_enrolled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.title, c.description, c.category, c.level,
    c.university, c.department, c.program, c.year_level, c.semester,
    (select count(*) from public.lms_lessons l where l.course_id = c.id) as lesson_count,
    (
      c.instructor_id = auth.uid()
      or exists (select 1 from public.lms_enrollments e where e.course_id = c.id and e.student_id = auth.uid())
    ) as already_enrolled
  from public.lms_courses c
  where auth.uid() is not null
    and c.is_published = true
    and c.is_catalog = true
    and c.instructor_id is distinct from auth.uid()
  order by c.created_at asc;
$$;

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

  select c.id, c.title, c.is_published, c.is_catalog into v_course
  from public.lms_courses c
  where c.id = p_course_id;

  if v_course.id is null or not v_course.is_published or not v_course.is_catalog then
    raise exception 'Course not found or not available in the shared catalog';
  end if;

  insert into public.lms_enrollments (course_id, student_id)
  values (v_course.id, v_user_id)
  on conflict (course_id, student_id) do nothing;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (v_user_id, v_course.id, 'enrolled_self_paced', 'course', v_course.id::text, jsonb_build_object('title', v_course.title));

  return v_course.id;
end;
$function$;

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
  if v_user_id is null then raise exception 'Sign in before joining a course'; end if;
  if v_code !~ '^[A-Z0-9]{8,16}$' then raise exception 'Enter a valid course code'; end if;

  select c.id into v_course_id
  from public.lms_courses c
  where c.join_code = v_code
    and c.is_published = true
    and c.is_catalog = true;

  if v_course_id is null then raise exception 'Course code is invalid or the course is not open'; end if;

  insert into public.lms_enrollments (course_id, student_id)
  values (v_course_id, v_user_id)
  on conflict (course_id, student_id) do nothing;

  insert into public.lms_activity_logs (actor_id, course_id, action, entity_type, entity_id, details)
  values (v_user_id, v_course_id, 'enrolled_via_code', 'course', v_course_id::text, jsonb_build_object('join_code', v_code));

  return v_course_id;
end;
$function$;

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
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select l.course_id into v_course_id
  from public.lms_lessons l
  where l.id = p_lesson_id;

  if v_course_id is null or not public.lms_can_access_course(v_course_id) then
    raise exception 'You are not authorized to update progress for this lesson';
  end if;

  perform set_config('eduvance.rpc_verified_progress', 'on', true);

  insert into public.lms_progress (student_id, lesson_id, completed, completed_at, verified, verified_via, updated_at)
  values (
    v_user_id, p_lesson_id, coalesce(p_completed, true),
    case when coalesce(p_completed, true) then now() else null end,
    coalesce(p_completed, true), 'rpc_lesson_study', now()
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
    v_user_id, v_course_id,
    case when v_row.completed then 'verified_lesson_complete' else 'lesson_marked_incomplete' end,
    'lesson', p_lesson_id::text, jsonb_build_object('verified', v_row.verified)
  );

  return v_row;
end;
$function$;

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
  if v_user_id is null then return 0; end if;

  for v_act in
    select a.id, a.course_id, a.title, a.due_at, c.title as course_title
    from public.lms_activities a
    join public.lms_courses c on c.id = a.course_id
    where public.lms_can_access_course(a.course_id)
      and a.due_at >= now() - interval '7 days'
      and a.due_at <= now() + interval '72 hours'
      and not exists (select 1 from public.lms_submissions s where s.activity_id = a.id and s.student_id = v_user_id)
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

    insert into public.lms_notifications (user_id, course_id, created_by, title, message, type, is_read, dedupe_key)
    values (v_user_id, v_act.course_id, null, v_title, v_msg, 'deadline_reminder', false, 'activity:' || v_act.id::text || ':' || v_bucket)
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;

    get diagnostics v_rowcount = row_count;
    v_inserted := v_inserted + v_rowcount;
  end loop;

  return v_inserted;
end;
$function$;

create or replace function public.lms_search_workspace(p_query text, p_type text default 'all')
returns table (
  item_type text, id uuid, course_id uuid, title text, subtitle text,
  action text, icon_name text, rank real
)
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select
      nullif(btrim(coalesce(p_query, '')), '') as q,
      replace(replace(replace(nullif(btrim(coalesce(p_query, '')), ''), '\', '\\'), '%', '\%'), '_', '\_') as q_like,
      case lower(coalesce(nullif(btrim(p_type), ''), 'all'))
        when 'subjects' then 'subject'
        when 'lessons' then 'lesson'
        when 'topics' then 'topic'
        when 'materials' then 'material'
        when 'activities' then 'activity'
        else lower(coalesce(nullif(btrim(p_type), ''), 'all'))
      end as t,
      websearch_to_tsquery('simple', btrim(coalesce(p_query, ''))) as tsq
  ),
  all_results as (
    select
      'subject'::text as item_type, c.id, c.id as course_id, c.title,
      coalesce(nullif(concat_ws(' · ', nullif(c.department, ''), nullif(c.category, '')), ''), 'Subject') as subtitle,
      'open-subject'::text as action, 'courses'::text as icon_name, 1.0::real as rank
    from public.lms_courses c, params p
    where auth.uid() is not null and p.q is not null and p.t in ('all', 'subject')
      and public.lms_can_access_course(c.id)
      and (
        c.title ilike '%' || p.q_like || '%' escape '\'
        or coalesce(c.description, '') ilike '%' || p.q_like || '%' escape '\'
        or coalesce(c.department, '') ilike '%' || p.q_like || '%' escape '\'
        or coalesce(c.category, '') ilike '%' || p.q_like || '%' escape '\'
        or coalesce(c.program, '') ilike '%' || p.q_like || '%' escape '\'
      )
    union all
    select
      'lesson'::text as item_type, l.id, l.course_id, l.title,
      c.title || ' · Lesson ' || l.position::text as subtitle,
      'open-lesson'::text as action, 'book'::text as icon_name, 0.95::real as rank
    from public.lms_lessons l join public.lms_courses c on c.id = l.course_id, params p
    where auth.uid() is not null and p.q is not null and p.t in ('all', 'lesson')
      and public.lms_can_access_course(l.course_id)
      and (l.title ilike '%' || p.q_like || '%' escape '\' or coalesce(l.content, '') ilike '%' || p.q_like || '%' escape '\')
    union all
    select
      'topic'::text as item_type, s.id, s.course_id, s.title,
      coalesce(c.title, 'Module') as subtitle,
      'view-topic-materials'::text as action, 'subjects'::text as icon_name, 0.9::real as rank
    from public.lms_subjects s join public.lms_courses c on c.id = s.course_id, params p
    where auth.uid() is not null and p.q is not null and p.t in ('all', 'topic')
      and public.lms_can_access_course(s.course_id)
      and (not s.is_personal or s.created_by = auth.uid())
      and (s.title ilike '%' || p.q_like || '%' escape '\' or coalesce(s.code, '') ilike '%' || p.q_like || '%' escape '\' or coalesce(s.description, '') ilike '%' || p.q_like || '%' escape '\')
    union all
    select
      'material'::text as item_type, m.id, m.course_id, m.title,
      case
        when coalesce(m.content_text, '') ilike '%' || p.q_like || '%' escape '\'
          then coalesce(c.title, 'Subject') || ' · Match found in document content'
        else coalesce(c.title, 'Study material')
      end as subtitle,
      'preview-material'::text as action,
      case when m.external_url is not null then 'link' when m.material_type = 'image' then 'image' else 'file' end as icon_name,
      greatest(ts_rank(to_tsvector('simple', coalesce(m.title, '') || ' ' || coalesce(m.description, '') || ' ' || coalesce(m.content_text, '')), p.tsq), 0.5)::real as rank
    from public.lms_materials m join public.lms_courses c on c.id = m.course_id, params p
    where auth.uid() is not null and p.q is not null and p.t in ('all', 'material')
      and public.lms_can_access_course(m.course_id)
      and (not m.is_personal or m.uploaded_by = auth.uid())
      and (
        to_tsvector('simple', coalesce(m.title, '') || ' ' || coalesce(m.description, '') || ' ' || coalesce(m.content_text, '')) @@ p.tsq
        or m.title ilike '%' || p.q_like || '%' escape '\'
        or coalesce(m.description, '') ilike '%' || p.q_like || '%' escape '\'
        or coalesce(m.content_text, '') ilike '%' || p.q_like || '%' escape '\'
      )
    union all
    select
      'activity'::text as item_type, a.id, a.course_id, a.title,
      coalesce(c.title, 'Assignment') as subtitle,
      'submit-activity'::text as action, 'activities'::text as icon_name, 0.85::real as rank
    from public.lms_activities a join public.lms_courses c on c.id = a.course_id, params p
    where auth.uid() is not null and p.q is not null and p.t in ('all', 'activity')
      and public.lms_can_access_course(a.course_id)
      and (a.title ilike '%' || p.q_like || '%' escape '\' or coalesce(a.description, '') ilike '%' || p.q_like || '%' escape '\')
  )
  select * from all_results order by rank desc, title asc limit 40;
$$;

revoke all on function public.lms_list_available_courses() from public;
revoke all on function public.lms_enroll_in_course(uuid) from public;
revoke all on function public.lms_join_course(text) from public;
revoke all on function public.lms_set_lesson_progress(uuid, boolean) from public;
revoke all on function public.lms_sync_due_reminders() from public;
revoke all on function public.lms_search_workspace(text, text) from public;

grant execute on function public.lms_list_available_courses() to authenticated;
grant execute on function public.lms_enroll_in_course(uuid) to authenticated;
grant execute on function public.lms_join_course(text) to authenticated;
grant execute on function public.lms_set_lesson_progress(uuid, boolean) to authenticated;
grant execute on function public.lms_sync_due_reminders() to authenticated;
grant execute on function public.lms_search_workspace(text, text) to authenticated;

-- ============================================================================
-- 6. INDEXES FOR PERFORMANCE
-- ============================================================================

create index if not exists lms_courses_instructor_created_idx on public.lms_courses (instructor_id, created_at desc);
create index if not exists lms_subjects_course_pos_created_idx on public.lms_subjects (course_id, position, created_at);
create index if not exists lms_materials_course_created_idx on public.lms_materials (course_id, created_at desc);
create index if not exists lms_bookmarks_user_created_idx on public.lms_bookmarks (user_id, created_at desc);
create unique index if not exists lms_bookmarks_user_course_uidx on public.lms_bookmarks (user_id, course_id) where course_id is not null;
create unique index if not exists lms_bookmarks_user_lesson_uidx on public.lms_bookmarks (user_id, lesson_id) where lesson_id is not null;
create unique index if not exists lms_bookmarks_user_subject_uidx on public.lms_bookmarks (user_id, subject_id) where subject_id is not null;
create unique index if not exists lms_bookmarks_user_material_uidx on public.lms_bookmarks (user_id, material_id) where material_id is not null;
create index if not exists lms_announcements_course_created_idx on public.lms_announcements (course_id, created_at desc);
create index if not exists lms_calendar_events_user_starts_idx on public.lms_calendar_events (user_id, starts_at);
create index if not exists lms_notifications_user_read_created_idx on public.lms_notifications (user_id, is_read, created_at desc);
create index if not exists lms_activities_course_due_idx on public.lms_activities (course_id, due_at);
create index if not exists lms_submissions_student_submitted_idx on public.lms_submissions (student_id, submitted_at desc);
create index if not exists lms_activity_logs_actor_created_idx on public.lms_activity_logs (actor_id, created_at desc);

-- ============================================================================
-- 7. STORAGE BUCKET & RLS POLICIES (PRIVILEGE-SAFE FOR SQL EDITOR)
-- ============================================================================

do $storage_setup$
begin
  insert into storage.buckets (id, name, public, file_size_limit)
  values ('lms-materials', 'lms-materials', false, 20971520)
  on conflict (id) do update
    set public = false,
        file_size_limit = 20971520;

  drop policy if exists lms_materials_storage_insert_authenticated on storage.objects;
  create policy lms_materials_storage_insert_authenticated on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and name !~ '(\.\.|//|\\)'
      and array_length(storage.foldername(ltrim(name, '/')), 1) = 3
      and (storage.foldername(ltrim(name, '/')))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and (storage.foldername(ltrim(name, '/')))[2] = auth.uid()::text
      and (storage.foldername(ltrim(name, '/')))[3] = 'personal'
      and public.lms_can_access_course(public.lms_storage_course_id(name))
    );

  drop policy if exists lms_materials_storage_select_authenticated on storage.objects;
  create policy lms_materials_storage_select_authenticated on storage.objects
    for select to authenticated
    using (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and (
        (
          array_length(storage.foldername(ltrim(name, '/')), 1) = 3
          and (
            (
              (storage.foldername(ltrim(name, '/')))[3] = 'personal'
              and (storage.foldername(ltrim(name, '/')))[2] = auth.uid()::text
              and public.lms_can_access_course(public.lms_storage_course_id(name))
            )
            or (
              (storage.foldername(ltrim(name, '/')))[3] = 'official'
              and public.lms_can_access_course(public.lms_storage_course_id(name))
            )
          )
        )
        or exists (
          select 1
          from public.lms_materials m
          where ltrim(coalesce(m.storage_path, ''), '/') = ltrim(name, '/')
            and (not m.is_personal or m.uploaded_by = auth.uid())
            and public.lms_can_access_course(m.course_id)
        )
      )
    );

  drop policy if exists lms_materials_storage_delete_authenticated on storage.objects;
  create policy lms_materials_storage_delete_authenticated on storage.objects
    for delete to authenticated
    using (
      bucket_id = 'lms-materials'
      and auth.uid() is not null
      and array_length(storage.foldername(ltrim(name, '/')), 1) = 3
      and (storage.foldername(ltrim(name, '/')))[3] = 'personal'
      and (storage.foldername(ltrim(name, '/')))[2] = auth.uid()::text
    );
exception
  when insufficient_privilege then
    raise notice 'Skipped storage.objects policy updates (non-owner role). Configure Storage -> Policies in Supabase Dashboard if needed.';
end;
$storage_setup$;

notify pgrst, 'reload schema';
commit;
