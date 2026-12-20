-- Additive student profile, declaration, assessment, report and certification schema.
-- Existing organizations, placements, students and assessments tables are reused.
alter table public.students
  add column if not exists id_number text,
  add column if not exists campus text,
  add column if not exists year_of_study text,
  add column if not exists postal_address text;

create table if not exists public.declarations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  placement_id uuid not null references public.placements(id) on delete cascade,
  agreed boolean not null default false check (agreed = true),
  signature text not null check (length(trim(signature)) between 2 and 160),
  signed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(student_id, placement_id)
);
alter table public.declarations enable row level security;
grant select, insert on public.declarations to authenticated;
revoke all on public.declarations from anon;
create policy "Students read own declarations" on public.declarations
for select to authenticated using (exists(select 1 from public.students s where s.id=declarations.student_id and s.profile_id=(select auth.uid())));
create policy "Students sign own declaration" on public.declarations
for insert to authenticated with check (
  agreed = true and exists(select 1 from public.students s where s.id=declarations.student_id and s.profile_id=(select auth.uid()))
  and exists(select 1 from public.placements p where p.id=declarations.placement_id and p.student_id=declarations.student_id)
);

create table if not exists public.final_report (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  placement_id uuid not null references public.placements(id) on delete cascade,
  org_background text,
  org_structure text,
  purpose text,
  challenges text,
  resolutions text,
  findings text,
  recommendations text,
  conclusions text,
  generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(student_id, placement_id)
);
alter table public.final_report enable row level security;
grant select, insert, update on public.final_report to authenticated;
revoke all on public.final_report from anon;
create policy "Students manage own final report" on public.final_report
for all to authenticated using (
  exists(select 1 from public.students s where s.id=final_report.student_id and s.profile_id=(select auth.uid()))
) with check (
  exists(select 1 from public.students s where s.id=final_report.student_id and s.profile_id=(select auth.uid()))
  and exists(select 1 from public.placements p where p.id=final_report.placement_id and p.student_id=final_report.student_id)
);
create policy "Institution staff read scoped final reports" on public.final_report
for select to authenticated using (
  private.current_role() in ('admin','ilo')
  or (private.current_role() in ('hod','dilo') and exists(
    select 1 from public.students s where s.id=final_report.student_id and s.department_id=(select private.current_department_id())
  ))
);

create table if not exists public.certifications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  placement_id uuid not null references public.placements(id) on delete cascade,
  org_name text,
  field_supervisor_name text,
  field_signature text,
  field_date date,
  field_stamp_url text,
  ilo_name text,
  ilo_signature text,
  ilo_date date,
  ilo_stamp_url text,
  status text not null default 'pending' check (status in ('pending','certified')),
  certified_by uuid references public.profiles(id),
  certified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(student_id, placement_id)
);
alter table public.certifications enable row level security;
grant select on public.certifications to authenticated;
grant insert, update on public.certifications to authenticated;
revoke all on public.certifications from anon;
create policy "Students read own certification" on public.certifications
for select to authenticated using (exists(select 1 from public.students s where s.id=certifications.student_id and s.profile_id=(select auth.uid())));
create policy "ILO and admin manage certification" on public.certifications
for all to authenticated using (private.current_role() in ('admin','ilo'))
with check (private.current_role() in ('admin','ilo'));
create policy "Department staff read certifications" on public.certifications
for select to authenticated using (
  private.current_role() in ('hod','dilo') and exists(
    select 1 from public.students s where s.id=certifications.student_id and s.department_id=(select private.current_department_id())
  )
);

alter table public.assessments
  add column if not exists assessor_type text,
  add column if not exists assessor_name text,
  add column if not exists did_activities_under_supervision boolean,
  add column if not exists scores_json jsonb,
  add column if not exists total_score numeric,
  add column if not exists signature text,
  add column if not exists assessment_date date,
  add column if not exists stamp_url text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname='assessments_assessor_type_check') then
    alter table public.assessments add constraint assessments_assessor_type_check
      check (assessor_type is null or assessor_type in ('mentor','college'));
  end if;
  if not exists (select 1 from pg_constraint where conname='assessments_total_score_check') then
    alter table public.assessments add constraint assessments_total_score_check
      check (total_score is null or total_score between 0 and 100);
  end if;
end $$;

create unique index if not exists assessments_one_mentor_per_placement
  on public.assessments(placement_id) where assessor_type = 'mentor';
create unique index if not exists assessments_one_college_per_placement
  on public.assessments(placement_id) where assessor_type = 'college';
