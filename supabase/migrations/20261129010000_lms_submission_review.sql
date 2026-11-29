begin;

drop policy if exists lms_profiles_select_course_students on public.lms_profiles;
create policy lms_profiles_select_course_students on public.lms_profiles
  for select to authenticated
  using (
    exists (
      select 1
      from public.lms_enrollments e
      join public.lms_courses c on c.id = e.course_id
      where e.student_id = lms_profiles.id
        and c.instructor_id = auth.uid()
    )
  );

notify pgrst, 'reload schema';
commit;
