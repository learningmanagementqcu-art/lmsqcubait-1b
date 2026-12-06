-- EduVance Migration: Fix Material Storage Preview RLS & Add Full-Text Workspace Search RPC
-- Non-destructive; safe to run in Supabase Dashboard -> SQL Editor.

begin;

-- 1. Storage SELECT policy: allow signed URLs for accessible official & personal material objects
drop policy if exists lms_materials_storage_select_authenticated on storage.objects;
create policy lms_materials_storage_select_authenticated on storage.objects
  for select to authenticated
  using (
    bucket_id = 'lms-materials'
    and auth.uid() is not null
    and (
      (
        array_length(storage.foldername(name), 1) = 3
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
      )
      or exists (
        select 1
        from public.lms_materials m
        where ltrim(m.storage_path, '/') = ltrim(name, '/')
          and (not m.is_personal or m.uploaded_by = auth.uid())
          and public.lms_can_access_course(m.course_id)
      )
    )
  );

-- 2. Full-text + keyword search RPC across subjects, lessons, modules, materials, and assignments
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
      coalesce(nullif(btrim(p_type), ''), 'all') as t,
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
        c.title ilike '%' || p.q || '%'
        or coalesce(c.description, '') ilike '%' || p.q || '%'
        or coalesce(c.department, '') ilike '%' || p.q || '%'
        or coalesce(c.category, '') ilike '%' || p.q || '%'
        or coalesce(c.program, '') ilike '%' || p.q || '%'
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
        l.title ilike '%' || p.q || '%'
        or coalesce(l.content, '') ilike '%' || p.q || '%'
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
        s.title ilike '%' || p.q || '%'
        or coalesce(s.code, '') ilike '%' || p.q || '%'
        or coalesce(s.description, '') ilike '%' || p.q || '%'
      )

    union all

    select
      'material'::text as item_type,
      m.id,
      m.course_id,
      m.title,
      case
        when coalesce(m.content_text, '') ilike '%' || p.q || '%'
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
        or m.title ilike '%' || p.q || '%'
        or coalesce(m.description, '') ilike '%' || p.q || '%'
        or coalesce(m.content_text, '') ilike '%' || p.q || '%'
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
        a.title ilike '%' || p.q || '%'
        or coalesce(a.description, '') ilike '%' || p.q || '%'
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
