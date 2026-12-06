-- Students may submit contact details but cannot self-verify their placement.
drop policy if exists "students submit own placement confirmation" on public.student_placement_confirmations;
create policy "students submit own unverified placement confirmation"
on public.student_placement_confirmations for insert to authenticated
with check (
  student_id=private.current_student_id()
  and institution_verified_at is null
  and verified_by is null
  and verification_comment is null
);