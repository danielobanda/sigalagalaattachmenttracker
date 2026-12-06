-- Students may correct supervisor details only while the placement is unverified.
drop policy if exists "students update own unverified placement contact" on public.student_placement_confirmations;
create policy "students update own unverified placement contact"
on public.student_placement_confirmations for update to authenticated
using (student_id=private.current_student_id() and institution_verified_at is null)
with check (student_id=private.current_student_id() and institution_verified_at is null and verified_by is null);

-- Only the college Admin/HOD can mark the workplace contact verified.
drop policy if exists "authorized staff verify placement confirmations" on public.student_placement_confirmations;
create policy "authorized college staff verify placement confirmations"
on public.student_placement_confirmations for update to authenticated
using (private.current_role()=any(array['admin'::portal_role,'hod'::portal_role]) and private.can_access_student(student_id))
with check (private.current_role()=any(array['admin'::portal_role,'hod'::portal_role]) and private.can_access_student(student_id));