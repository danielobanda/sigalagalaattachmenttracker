-- Prevent recursive profiles RLS evaluation by resolving the signed-in
-- user's department through a SECURITY DEFINER helper.
create or replace function private.current_department_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.department_id
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active = true
  limit 1
$$;

revoke all on function private.current_department_id() from public;
grant execute on function private.current_department_id() to authenticated;

drop policy if exists "profiles read self or authorized" on public.profiles;
create policy "profiles read self or authorized"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or private.current_role() = 'admin'
  or (private.current_role() = 'hod' and department_id = (select private.current_department_id()))
  or exists (
    select 1
    from public.placements pl
    join public.students s on s.id = pl.student_id
    where s.profile_id = profiles.id
      and (pl.academic_supervisor_id = (select auth.uid())
        or pl.industrial_supervisor_id = (select auth.uid()))
  )
);

drop policy if exists "users update own safe profile fields" on public.profiles;
create policy "users update own safe profile fields"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (
  id = (select auth.uid())
  and role = private.current_role()
  and department_id is not distinct from (select private.current_department_id())
  and is_active = true
);

drop policy if exists "admins and hods manage students" on public.students;
create policy "admins and hods manage students"
on public.students for all to authenticated
using (
  private.current_role() = 'admin'
  or (private.current_role() = 'hod' and department_id = (select private.current_department_id()))
)
with check (
  private.current_role() = 'admin'
  or (private.current_role() = 'hod' and department_id = (select private.current_department_id()))
);

drop policy if exists "admins and hods manage placements" on public.placements;
create policy "admins and hods manage placements"
on public.placements for all to authenticated
using (
  private.current_role() = 'admin'
  or (private.current_role() = 'hod' and exists (
    select 1 from public.students s
    where s.id = placements.student_id
      and s.department_id = (select private.current_department_id())
  ))
)
with check (
  private.current_role() = 'admin'
  or (private.current_role() = 'hod' and exists (
    select 1 from public.students s
    where s.id = placements.student_id
      and s.department_id = (select private.current_department_id())
  ))
);
