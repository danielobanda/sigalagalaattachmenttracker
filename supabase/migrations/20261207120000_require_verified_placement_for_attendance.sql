drop policy if exists "students create own attendance" on public.attendance_checkins;
create policy "students create own verified placement attendance"
on public.attendance_checkins
for insert to authenticated
with check (
  student_id = private.current_student_id()
  and placement_id is not null
  and exists (
    select 1
    from public.placements pl
    join public.student_placement_confirmations pc
      on pc.placement_id = pl.id
     and pc.student_id = pl.student_id
    where pl.id = attendance_checkins.placement_id
      and pl.student_id = attendance_checkins.student_id
      and pl.status = 'active'
      and pc.institution_verified_at is not null
  )
);