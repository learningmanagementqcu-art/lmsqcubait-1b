begin;

alter table public.lms_courses
  add column if not exists join_code text;

update public.lms_courses
set join_code = upper(substr(md5(gen_random_uuid()::text), 1, 8))
where join_code is null
  or length(btrim(join_code)) = 0
  or join_code !~ '^[A-Z0-9]{8,16}$';

update public.lms_courses
set join_code = upper(btrim(join_code))
where join_code is distinct from upper(btrim(join_code));

alter table public.lms_courses
  alter column join_code set default upper(substr(md5(gen_random_uuid()::text), 1, 8));
alter table public.lms_courses
  alter column join_code set not null;

alter table public.lms_courses
  drop constraint if exists lms_courses_join_code_format_check;
alter table public.lms_courses
  add constraint lms_courses_join_code_format_check
  check (join_code ~ '^[A-Z0-9]{8,16}$' and join_code = upper(join_code));

create unique index if not exists lms_courses_join_code_uidx
  on public.lms_courses (join_code);

revoke select on public.lms_courses from anon;
revoke update on public.lms_enrollments from authenticated;
revoke delete on public.lms_progress from authenticated;

do $cleanup$
declare
  policy_record record;
begin
  for policy_record in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'lms_courses', 'lms_enrollments', 'lms_lessons', 'lms_subjects',
        'lms_materials', 'lms_progress', 'lms_submissions'
      )
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  end loop;
end;
$cleanup$;

create policy lms_courses_select_private on public.lms_courses
  for select to authenticated
  using (
    public.lms_is_admin()
    or instructor_id = auth.uid()
    or public.lms_is_enrolled(lms_courses.id)
  );

create policy lms_courses_insert_instructor on public.lms_courses
  for insert to authenticated
  with check (instructor_id = auth.uid());

create policy lms_courses_update_owner_or_admin on public.lms_courses
  for update to authenticated
  using (instructor_id = auth.uid() or public.lms_is_admin())
  with check (instructor_id = auth.uid() or public.lms_is_admin());

create policy lms_courses_delete_owner_or_admin on public.lms_courses
  for delete to authenticated
  using (instructor_id = auth.uid() or public.lms_is_admin());

create policy lms_enrollments_select_authorized on public.lms_enrollments
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

create policy lms_enrollments_insert_admin on public.lms_enrollments
  for insert to authenticated
  with check (public.lms_is_admin());

create policy lms_enrollments_delete_authorized on public.lms_enrollments
  for delete to authenticated
  using (
    student_id = auth.uid()
    or public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

create policy lms_lessons_select_authorized on public.lms_lessons
  for select to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
    or public.lms_is_enrolled(lms_lessons.course_id)
  );

create policy lms_lessons_insert_instructor on public.lms_lessons
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

create policy lms_lessons_update_instructor on public.lms_lessons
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

create policy lms_lessons_delete_instructor on public.lms_lessons
  for delete to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1 from public.lms_courses c
      where c.id = course_id and c.instructor_id = auth.uid()
    )
  );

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

  return v_course_id;
end;
$function$;

revoke all on function public.lms_join_course(text) from public;
grant execute on function public.lms_join_course(text) to authenticated;

create policy lms_subjects_select_authorized on public.lms_subjects
  for select to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or (
      not is_personal
      and (
        public.lms_is_course_instructor(course_id)
        or public.lms_is_enrolled(course_id)
      )
    )
  );

create policy lms_subjects_insert_authorized on public.lms_subjects
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (is_personal and (
        public.lms_is_admin()
        or public.lms_is_course_instructor(course_id)
        or public.lms_is_enrolled(course_id)
      ))
      or (
        not is_personal
        and (public.lms_is_admin() or public.lms_is_course_instructor(course_id))
      )
    )
  );

create policy lms_subjects_update_authorized on public.lms_subjects
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  )
  with check (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  );

create policy lms_subjects_delete_authorized on public.lms_subjects
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and created_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  );

create policy lms_materials_select_authorized on public.lms_materials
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

create policy lms_materials_update_authorized on public.lms_materials
  for update to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  )
  with check (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  );

create policy lms_materials_delete_authorized on public.lms_materials
  for delete to authenticated
  using (
    public.lms_is_admin()
    or (is_personal and uploaded_by = auth.uid())
    or (not is_personal and public.lms_is_course_instructor(course_id))
  );

create policy lms_progress_select_authorized on public.lms_progress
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

create policy lms_progress_insert_own on public.lms_progress
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and exists (
        select 1
        from public.lms_lessons l
        where l.id = lesson_id and public.lms_is_enrolled(l.course_id)
      )
    )
  );

create policy lms_progress_update_own on public.lms_progress
  for update to authenticated
  using (student_id = auth.uid() or public.lms_is_admin())
  with check (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and exists (
        select 1
        from public.lms_lessons l
        where l.id = lesson_id and public.lms_is_enrolled(l.course_id)
      )
    )
  );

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

create policy lms_submissions_insert_own_or_admin on public.lms_submissions
  for insert to authenticated
  with check (
    public.lms_is_admin()
    or (
      student_id = auth.uid()
      and exists (
        select 1
        from public.lms_activities a
        where a.id = activity_id
          and a.is_published
          and public.lms_is_enrolled(a.course_id)
      )
    )
  );

create policy lms_submissions_update_authorized on public.lms_submissions
  for update to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
    or (
      student_id = auth.uid()
      and exists (
        select 1
        from public.lms_activities a
        where a.id = activity_id
          and a.is_published
          and public.lms_is_enrolled(a.course_id)
      )
    )
  )
  with check (
    public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
    or (
      student_id = auth.uid()
      and exists (
        select 1
        from public.lms_activities a
        where a.id = activity_id
          and a.is_published
          and public.lms_is_enrolled(a.course_id)
      )
    )
  );

create policy lms_submissions_delete_instructor_or_admin on public.lms_submissions
  for delete to authenticated
  using (
    public.lms_is_admin()
    or exists (
      select 1
      from public.lms_activities a
      where a.id = activity_id
        and public.lms_is_course_instructor(a.course_id)
    )
  );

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
  elsif tg_table_name = 'lms_subjects' then
    if new.course_id is distinct from old.course_id
      or new.created_by is distinct from old.created_by
      or new.is_personal is distinct from old.is_personal then
      raise exception 'Subject ownership and visibility cannot be changed';
    end if;
  elsif tg_table_name = 'lms_materials' then
    if new.course_id is distinct from old.course_id
      or new.subject_id is distinct from old.subject_id
      or new.uploaded_by is distinct from old.uploaded_by
      or new.is_personal is distinct from old.is_personal
      or new.storage_path is distinct from old.storage_path then
      raise exception 'Material ownership and storage cannot be changed';
    end if;
  elsif tg_table_name = 'lms_bookmarks' then
    if new.user_id is distinct from old.user_id
      or new.course_id is distinct from old.course_id
      or new.lesson_id is distinct from old.lesson_id
      or new.subject_id is distinct from old.subject_id
      or new.material_id is distinct from old.material_id then
      raise exception 'Bookmark identity cannot be changed';
    end if;
  elsif tg_table_name = 'lms_announcements' then
    if new.course_id is distinct from old.course_id
      or new.created_by is distinct from old.created_by then
      raise exception 'Announcement ownership cannot be changed';
    end if;
  elsif tg_table_name = 'lms_calendar_events' then
    if new.course_id is distinct from old.course_id
      or new.user_id is distinct from old.user_id
      or new.created_by is distinct from old.created_by then
      raise exception 'Calendar event ownership cannot be changed';
    end if;
  elsif tg_table_name = 'lms_activities' then
    if new.course_id is distinct from old.course_id
      or new.subject_id is distinct from old.subject_id
      or new.created_by is distinct from old.created_by then
      raise exception 'Activity ownership cannot be changed';
    end if;
  elsif tg_table_name = 'lms_submissions' then
    if new.activity_id is distinct from old.activity_id
      or new.student_id is distinct from old.student_id then
      raise exception 'Submission identity cannot be changed';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.lms_prevent_identity_change() from public;

drop trigger if exists trg_lms_courses_guard_identity on public.lms_courses;
create trigger trg_lms_courses_guard_identity
  before update on public.lms_courses
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_lessons_guard_identity on public.lms_lessons;
create trigger trg_lms_lessons_guard_identity
  before update on public.lms_lessons
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_enrollments_guard_identity on public.lms_enrollments;
create trigger trg_lms_enrollments_guard_identity
  before update on public.lms_enrollments
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_progress_guard_identity on public.lms_progress;
create trigger trg_lms_progress_guard_identity
  before update on public.lms_progress
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_subjects_guard_identity on public.lms_subjects;
create trigger trg_lms_subjects_guard_identity
  before update on public.lms_subjects
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_materials_guard_identity on public.lms_materials;
create trigger trg_lms_materials_guard_identity
  before update on public.lms_materials
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_bookmarks_guard_identity on public.lms_bookmarks;
create trigger trg_lms_bookmarks_guard_identity
  before update on public.lms_bookmarks
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_announcements_guard_identity on public.lms_announcements;
create trigger trg_lms_announcements_guard_identity
  before update on public.lms_announcements
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_calendar_events_guard_identity on public.lms_calendar_events;
create trigger trg_lms_calendar_events_guard_identity
  before update on public.lms_calendar_events
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_activities_guard_identity on public.lms_activities;
create trigger trg_lms_activities_guard_identity
  before update on public.lms_activities
  for each row execute function public.lms_prevent_identity_change();

drop trigger if exists trg_lms_submissions_guard_identity on public.lms_submissions;
create trigger trg_lms_submissions_guard_identity
  before update on public.lms_submissions
  for each row execute function public.lms_prevent_identity_change();

create or replace function public.lms_guard_material_storage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_folders text[];
begin
  if tg_op = 'UPDATE' then
    if new.storage_path is distinct from old.storage_path then
      raise exception 'Material storage path cannot be changed';
    end if;
    return new;
  end if;

  if new.storage_path is null then
    return new;
  end if;

  v_folders := storage.foldername(new.storage_path);
  if array_length(v_folders, 1) is distinct from 3 then
    raise exception 'Invalid material storage path';
  end if;

  if public.lms_storage_course_id(new.storage_path) is distinct from new.course_id
    or v_folders[2] is distinct from new.uploaded_by::text
    or v_folders[3] is distinct from (case when new.is_personal then 'personal' else 'official' end) then
    raise exception 'Material storage path does not match its course, uploader, and visibility';
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'lms-materials' and o.name = new.storage_path
  ) then
    raise exception 'Upload the file before creating its material record';
  end if;

  return new;
end;
$function$;

revoke all on function public.lms_guard_material_storage() from public;

drop trigger if exists trg_lms_materials_guard_storage on public.lms_materials;
create trigger trg_lms_materials_guard_storage
  before insert or update on public.lms_materials
  for each row execute function public.lms_guard_material_storage();

notify pgrst, 'reload schema';
commit;
