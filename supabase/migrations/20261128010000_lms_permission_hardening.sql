begin;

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

revoke update on public.lms_notifications from authenticated;
grant update (is_read, read_at) on public.lms_notifications to authenticated;

drop index if exists public.lms_subjects_course_code_uidx;
create unique index lms_subjects_course_code_uidx
  on public.lms_subjects (course_id, code)
  where code is not null and length(btrim(code)) > 0;

commit;
