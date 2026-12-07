-- ILO is a central college Attachment Office role for this single-institution deployment.
-- It must be able to see all student attachment records, not only rows assigned
-- to a per-student supervisor ID that the current submission flow does not set.
create or replace function private.can_access_student(target_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.current_role() = 'admin'
    or private.current_role() = 'industrial_supervisor'
    or (
      private.current_role() = 'hod'
      and exists (
        select 1
        from public.students s
        join public.profiles me on me.id = (select auth.uid())
        where s.id = target_student
          and s.department_id = me.department_id
      )
    )
    or (
      private.current_role() = 'supervisor'
      and exists (
        select 1
        from public.placements pl
        where pl.student_id = target_student
          and (pl.academic_supervisor_id = (select auth.uid())
            or pl.industrial_supervisor_id = (select auth.uid()))
      )
    )
    or target_student = private.current_student_id()
$function$;

-- The ILO owns institution-level employer follow-up calls. HOD access remains
-- restricted to students in the HOD's own department.
drop policy if exists "Authorized staff create department followups" on public.industry_supervisor_followups;
drop policy if exists "Authorized staff update department followups" on public.industry_supervisor_followups;
drop policy if exists "Authorized staff view department followups" on public.industry_supervisor_followups;

create policy "ILO admin and HOD create followups"
on public.industry_supervisor_followups
for insert to authenticated
with check (
  exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid())
      and pr.is_active = true
      and (
        pr.role in ('admin','industrial_supervisor')
        or (
          pr.role = 'hod'
          and exists (
            select 1 from public.students st
            where st.id = industry_supervisor_followups.student_id
              and st.department_id = pr.department_id
          )
        )
      )
  )
);

create policy "ILO admin and HOD update followups"
on public.industry_supervisor_followups
for update to authenticated
using (
  exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid())
      and pr.is_active = true
      and (
        pr.role in ('admin','industrial_supervisor')
        or (
          pr.role = 'hod'
          and exists (
            select 1 from public.students st
            where st.id = industry_supervisor_followups.student_id
              and st.department_id = pr.department_id
          )
        )
      )
  )
)
with check (
  exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid())
      and pr.is_active = true
      and (
        pr.role in ('admin','industrial_supervisor')
        or (
          pr.role = 'hod'
          and exists (
            select 1 from public.students st
            where st.id = industry_supervisor_followups.student_id
              and st.department_id = pr.department_id
          )
        )
      )
  )
);

create policy "ILO admin and HOD view followups"
on public.industry_supervisor_followups
for select to authenticated
using (
  exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid())
      and pr.is_active = true
      and (
        pr.role in ('admin','industrial_supervisor')
        or (
          pr.role = 'hod'
          and exists (
            select 1 from public.students st
            where st.id = industry_supervisor_followups.student_id
              and st.department_id = pr.department_id
          )
        )
      )
  )
);
