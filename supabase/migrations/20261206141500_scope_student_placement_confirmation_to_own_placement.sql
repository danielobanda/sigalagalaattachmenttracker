-- A student may submit or correct a contact only for their own placement.
drop policy if exists "students update own unverified placement contact" on public.student_placement_confirmations;
create policy "students update own unverified placement contact"
on public.student_placement_confirmations for update to authenticated
using (
  student_id=private.current_student_id()
  and institution_verified_at is null
  and exists(select 1 from public.placements p where p.id=student_placement_confirmations.placement_id and p.student_id=private.current_student_id())
)
with check (
  student_id=private.current_student_id()
  and institution_verified_at is null
  and verified_by is null
  and exists(select 1 from public.placements p where p.id=student_placement_confirmations.placement_id and p.student_id=private.current_student_id())
);

drop policy if exists "students submit own unverified placement confirmation" on public.student_placement_confirmations;
create policy "students submit own unverified placement confirmation"
on public.student_placement_confirmations for insert to authenticated
with check (
  student_id=private.current_student_id()
  and institution_verified_at is null
  and verified_by is null
  and verification_comment is null
  and exists(select 1 from public.placements p where p.id=student_placement_confirmations.placement_id and p.student_id=private.current_student_id())
);