-- Student attachment compliance workflow enhancements.
alter table public.attachment_documents
  add column if not exists document_type text not null default 'Other supporting document';

alter table public.logbook_entries
  add column if not exists hours_worked numeric(4,2) check (hours_worked is null or (hours_worked > 0 and hours_worked <= 24)),
  add column if not exists tools_used text,
  add column if not exists challenges text;

create table if not exists public.student_placement_confirmations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  placement_id uuid not null references public.placements(id) on delete cascade,
  student_confirmed_at timestamptz not null default now(),
  company_contact_name text,
  company_contact_email text,
  company_contact_phone text,
  institution_verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  verification_comment text,
  created_at timestamptz not null default now(),
  unique(student_id, placement_id)
);

alter table public.student_placement_confirmations enable row level security;
create policy "students read own placement confirmations"
  on public.student_placement_confirmations for select to authenticated
  using (student_id = private.current_student_id() or private.can_access_student(student_id));
create policy "students submit own placement confirmation"
  on public.student_placement_confirmations for insert to authenticated
  with check (student_id = private.current_student_id());
create policy "authorized staff verify placement confirmations"
  on public.student_placement_confirmations for update to authenticated
  using (private.current_role() in ('admin','hod','supervisor','industrial_supervisor') and private.can_access_student(student_id))
  with check (private.current_role() in ('admin','hod','supervisor','industrial_supervisor') and private.can_access_student(student_id));

create index if not exists placement_confirmations_student_idx
  on public.student_placement_confirmations(student_id, created_at desc);

-- Assessments remain readable by the student and writable only by assigned assessors.
drop policy if exists "authorized assessors manage assessments" on public.assessments;
create policy "authorized assessors manage assessments"
  on public.assessments for all to authenticated
  using (
    private.current_role() in ('admin','hod','supervisor','industrial_supervisor')
    and exists(select 1 from public.placements pl where pl.id=placement_id and private.can_access_student(pl.student_id))
  )
  with check (
    private.current_role() in ('admin','hod','supervisor','industrial_supervisor')
    and assessor_id = (select auth.uid())
    and exists(select 1 from public.placements pl where pl.id=placement_id and private.can_access_student(pl.student_id))
  );
