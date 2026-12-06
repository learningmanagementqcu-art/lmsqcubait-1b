-- EduVance Migration: Fix Material Storage Preview RLS & Add Full-Text Workspace Search RPC
-- Non-destructive; safe to run in Supabase Dashboard -> SQL Editor.

begin;

-- 1. Ensure content_text column exists & normalize leading-slash storage paths cleanly
alter table public.lms_materials
  add column if not exists content_text text;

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
  if tg_op = 'UPDATE' then
    if ltrim(coalesce(new.storage_path, ''), '/') is distinct from ltrim(coalesce(old.storage_path, ''), '/') then
      raise exception 'Material storage path cannot be changed';
    end if;
    return new;
  end if;

  if new.storage_path is null or length(btrim(new.storage_path)) = 0 then
    new.storage_path := null;
    return new;
  end if;

  v_path := ltrim(btrim(new.storage_path), '/');
  new.storage_path := v_path;
  v_folders := storage.foldername(v_path);

  if array_length(v_folders, 1) is distinct from 3 then
    raise exception 'Invalid material storage path';
  end if;

  if public.lms_storage_course_id(v_path) is distinct from new.course_id
    or v_folders[2] is distinct from new.uploaded_by::text
    or v_folders[3] is distinct from (case when new.is_personal then 'personal' else 'official' end) then
    raise exception 'Material storage path does not match its course, uploader, and visibility';
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'lms-materials'
      and ltrim(o.name, '/') = v_path
  ) then
    raise exception 'Upload the file before creating its material record';
  end if;

  return new;
end;
$function$;

-- 2. Storage bucket & SELECT policy: allow signed URLs for accessible official & personal material objects
-- Guarded with insufficient_privilege handler so Supabase SQL Editor never aborts if postgres is non-owner.
do $storage_preview_rls$
begin
  insert into storage.buckets (id, name, public, file_size_limit)
  values ('lms-materials', 'lms-materials', false, 20971520)
  on conflict (id) do update
    set public = false,
        file_size_limit = 20971520;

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
exception
  when insufficient_privilege then
    raise notice 'Skipped storage.objects policy update (non-owner role). Configure Storage -> Policies in Supabase Dashboard if needed.';
end;
$storage_preview_rls$;

-- 3. Full-text + keyword search RPC across subjects, lessons, modules, materials, and assignments
create or replace function public.lms_search_workspace(
  p_query text,
  p_type text default 'all'
)
returns table (
  item_type text,
  id uuid,
  course_id uuid,
  title text,
  subtitle text,
  action text,
  icon_name text,
  rank real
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
      'subject'::text as item_type,
      c.id,
      c.id as course_id,
      c.title,
      coalesce(nullif(concat_ws(' · ', nullif(c.department, ''), nullif(c.category, '')), ''), 'Subject') as subtitle,
      'open-subject'::text as action,
      'courses'::text as icon_name,
      1.0::real as rank
    from public.lms_courses c, params p
    where auth.uid() is not null
      and p.q is not null
      and p.t in ('all', 'subject')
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
      'lesson'::text as item_type,
      l.id,
      l.course_id,
      l.title,
      c.title || ' · Lesson ' || l.position::text as subtitle,
      'open-lesson'::text as action,
      'book'::text as icon_name,
      0.95::real as rank
    from public.lms_lessons l
    join public.lms_courses c on c.id = l.course_id, params p
    where auth.uid() is not null
      and p.q is not null
      and p.t in ('all', 'lesson')
      and public.lms_can_access_course(l.course_id)
      and (
        l.title ilike '%' || p.q_like || '%' escape '\'
        or coalesce(l.content, '') ilike '%' || p.q_like || '%' escape '\'
      )

    union all

    select
      'topic'::text as item_type,
      s.id,
      s.course_id,
      s.title,
      coalesce(c.title, 'Module') as subtitle,
      'view-topic-materials'::text as action,
      'subjects'::text as icon_name,
      0.9::real as rank
    from public.lms_subjects s
    join public.lms_courses c on c.id = s.course_id, params p
    where auth.uid() is not null
      and p.q is not null
      and p.t in ('all', 'topic')
      and public.lms_can_access_course(s.course_id)
      and (not s.is_personal or s.created_by = auth.uid())
      and (
        s.title ilike '%' || p.q_like || '%' escape '\'
        or coalesce(s.code, '') ilike '%' || p.q_like || '%' escape '\'
        or coalesce(s.description, '') ilike '%' || p.q_like || '%' escape '\'
      )

    union all

    select
      'material'::text as item_type,
      m.id,
      m.course_id,
      m.title,
      case
        when coalesce(m.content_text, '') ilike '%' || p.q_like || '%' escape '\'
          then 'Match found in document content'
        else coalesce(c.title, 'Study material')
      end as subtitle,
      'preview-material'::text as action,
      case
        when m.external_url is not null then 'link'
        when m.material_type = 'image' then 'image'
        else 'file'
      end as icon_name,
      greatest(
        ts_rank(
          to_tsvector('simple', coalesce(m.title, '') || ' ' || coalesce(m.description, '') || ' ' || coalesce(m.content_text, '')),
          p.tsq
        ),
        0.5
      )::real as rank
    from public.lms_materials m
    join public.lms_courses c on c.id = m.course_id, params p
    where auth.uid() is not null
      and p.q is not null
      and p.t in ('all', 'material')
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
      'activity'::text as item_type,
      a.id,
      a.course_id,
      a.title,
      coalesce(c.title, 'Assignment') as subtitle,
      'submit-activity'::text as action,
      'activities'::text as icon_name,
      0.85::real as rank
    from public.lms_activities a
    join public.lms_courses c on c.id = a.course_id, params p
    where auth.uid() is not null
      and p.q is not null
      and p.t in ('all', 'activity')
      and public.lms_can_access_course(a.course_id)
      and (
        a.title ilike '%' || p.q_like || '%' escape '\'
        or coalesce(a.description, '') ilike '%' || p.q_like || '%' escape '\'
      )
  )
  select *
  from all_results
  order by rank desc, title asc
  limit 40;
$$;

revoke all on function public.lms_search_workspace(text, text) from public;
grant execute on function public.lms_search_workspace(text, text) to authenticated;

notify pgrst, 'reload schema';

commit;
