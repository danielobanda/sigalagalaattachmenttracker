-- Use the SECURITY DEFINER department helper to avoid recursive profiles RLS.
drop policy if exists "profiles read self or authorized" on public.profiles;
create policy "profiles read self or authorized"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or private.current_role() = 'admin'
  or (
    private.current_role() in ('hod','dilo')
    and department_id = (select private.current_department_id())
  )
  or exists (
    select 1 from public.placements pl
    join public.students s on s.id = pl.student_id
    where s.profile_id = profiles.id
      and (pl.academic_supervisor_id = (select auth.uid()) or pl.industrial_supervisor_id = (select auth.uid()))
  )
);
