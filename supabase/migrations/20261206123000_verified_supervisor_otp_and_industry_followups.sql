-- OTP hardening and industry supervisor follow-up scheduling.
-- Applied to the Sigalagala Supabase project before this migration was committed.

alter table public.supervisor_qr_verifications
  add column if not exists otp_hash text,
  add column if not exists otp_expires_at timestamptz,
  add column if not exists otp_attempts integer not null default 0,
  add column if not exists otp_verified_at timestamptz,
  add column if not exists otp_last_sent_at timestamptz,
  add column if not exists otp_send_count integer not null default 0,
  add column if not exists otp_window_started_at timestamptz;

create table if not exists public.industry_supervisor_followups (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  followup_number smallint not null,
  scheduled_for date not null,
  status text not null default 'scheduled' check (status in ('scheduled','completed','unreachable','rescheduled','cancelled')),
  supervisor_name text,
  supervisor_phone text,
  called_by uuid references public.profiles(id) on delete set null,
  called_at timestamptz,
  attendance_status text check (attendance_status is null or attendance_status in ('regular','irregular','rarely','unknown')),
  punctuality text check (punctuality is null or punctuality in ('punctual','sometimes_late','often_late','unknown')),
  task_performance text check (task_performance is null or task_performance in ('excellent','good','fair','poor','unknown')),
  skills_progress text check (skills_progress is null or skills_progress in ('excellent','good','fair','needs_support','unknown')),
  conduct text check (conduct is null or conduct in ('excellent','good','fair','poor','unknown')),
  overall_rating text check (overall_rating is null or overall_rating in ('excellent','good','fair','poor','needs_attention')),
  feedback text,
  next_followup_at date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (placement_id, followup_number)
);

create index if not exists industry_followups_due_idx on public.industry_supervisor_followups(status, scheduled_for);
create index if not exists industry_followups_student_idx on public.industry_supervisor_followups(student_id, scheduled_for desc);

alter table public.industry_supervisor_followups enable row level security;
revoke all on public.industry_supervisor_followups from anon;
grant select, insert, update on public.industry_supervisor_followups to authenticated;
grant all on public.industry_supervisor_followups to service_role;

drop policy if exists "Authorized staff view department followups" on public.industry_supervisor_followups;
create policy "Authorized staff view department followups"
on public.industry_supervisor_followups for select to authenticated
using (exists (select 1 from public.profiles pr where pr.id=(select auth.uid()) and
  (pr.role='admin' or (pr.role='hod' and exists (select 1 from public.students st where st.id=industry_supervisor_followups.student_id and st.department_id=pr.department_id)))));

drop policy if exists "Authorized staff create department followups" on public.industry_supervisor_followups;
create policy "Authorized staff create department followups"
on public.industry_supervisor_followups for insert to authenticated
with check (exists (select 1 from public.profiles pr where pr.id=(select auth.uid()) and
  (pr.role='admin' or (pr.role='hod' and exists (select 1 from public.students st where st.id=industry_supervisor_followups.student_id and st.department_id=pr.department_id)))));

drop policy if exists "Authorized staff update department followups" on public.industry_supervisor_followups;
create policy "Authorized staff update department followups"
on public.industry_supervisor_followups for update to authenticated
using (exists (select 1 from public.profiles pr where pr.id=(select auth.uid()) and
  (pr.role='admin' or (pr.role='hod' and exists (select 1 from public.students st where st.id=industry_supervisor_followups.student_id and st.department_id=pr.department_id)))))
with check (exists (select 1 from public.profiles pr where pr.id=(select auth.uid()) and
  (pr.role='admin' or (pr.role='hod' and exists (select 1 from public.students st where st.id=industry_supervisor_followups.student_id and st.department_id=pr.department_id)))));

create or replace function public.schedule_industry_followups_for_verified_placement()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_start date; v_end date; v_base date; v_days integer; v_n smallint;
begin
  if new.institution_verified_at is null or (tg_op='UPDATE' and old.institution_verified_at is not null) then return new; end if;
  select start_date,end_date into v_start,v_end from public.placements where id=new.placement_id;
  v_base:=coalesce(v_start,current_date);
  foreach v_days in array array[14,35,56] loop
    v_n:=case v_days when 14 then 1 when 35 then 2 else 3 end;
    if v_end is null or v_base+v_days<=v_end then
      insert into public.industry_supervisor_followups(placement_id,student_id,followup_number,scheduled_for,supervisor_name,supervisor_phone,created_by)
      values(new.placement_id,new.student_id,v_n,v_base+v_days,new.company_contact_name,new.company_contact_phone,new.verified_by)
      on conflict(placement_id,followup_number) do nothing;
    end if;
  end loop;
  return new;
end; $$;

drop trigger if exists schedule_industry_followups_after_placement_verification on public.student_placement_confirmations;
create trigger schedule_industry_followups_after_placement_verification
after insert or update of institution_verified_at on public.student_placement_confirmations
for each row execute function public.schedule_industry_followups_for_verified_placement();

insert into public.industry_supervisor_followups(placement_id,student_id,followup_number,scheduled_for,supervisor_name,supervisor_phone,created_by)
select c.placement_id,c.student_id,x.n,coalesce(p.start_date,current_date)+x.days,c.company_contact_name,c.company_contact_phone,c.verified_by
from public.student_placement_confirmations c join public.placements p on p.id=c.placement_id
cross join (values(1,14),(2,35),(3,56)) x(n,days)
where c.institution_verified_at is not null and (p.end_date is null or coalesce(p.start_date,current_date)+x.days<=p.end_date)
on conflict(placement_id,followup_number) do nothing;

create or replace function public.verify_supervisor_qr_otp(p_token_hash text,p_otp_hash text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_match boolean;
begin
  select (q.otp_hash=p_otp_hash) into v_match
  from public.supervisor_qr_verifications q
  where q.token_hash=p_token_hash and q.otp_expires_at>now() and q.expires_at>now()
    and q.consumed_at is null and q.otp_verified_at is null and q.otp_attempts<5
    and exists(select 1 from public.logbook_entries e join public.student_placement_confirmations c
      on c.placement_id=e.placement_id and c.student_id=e.student_id
      where e.id=q.logbook_entry_id and c.institution_verified_at is not null
        and nullif(trim(c.company_contact_phone),'') is not null)
  for update;
  if not found then return false; end if;
  update public.supervisor_qr_verifications
  set otp_attempts=otp_attempts+1,
      otp_verified_at=case when v_match then now() else null end
  where token_hash=p_token_hash;
  return coalesce(v_match,false);
end; $$;

revoke all on function public.verify_supervisor_qr_otp(text,text) from public,anon,authenticated;
grant execute on function public.verify_supervisor_qr_otp(text,text) to service_role;

create or replace function public.complete_supervisor_qr_verification(p_token_hash text,p_decision text,p_supervisor_name text,p_supervisor_phone text,p_comment text default null)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_entry_id uuid; v_entry_status text;
begin
  if p_decision not in ('approved','rejected') then return false; end if;
  select q.logbook_entry_id into v_entry_id
  from public.supervisor_qr_verifications q
  join public.logbook_entries e on e.id=q.logbook_entry_id
  join public.student_placement_confirmations c on c.placement_id=e.placement_id and c.student_id=e.student_id
  where q.token_hash=p_token_hash and q.consumed_at is null and q.expires_at>now()
    and q.otp_verified_at is not null and c.institution_verified_at is not null
    and c.company_contact_name=p_supervisor_name and c.company_contact_phone=p_supervisor_phone
  for update of q;
  if v_entry_id is null then return false; end if;
  select status into v_entry_status from public.logbook_entries where id=v_entry_id for update;
  if v_entry_status is null or lower(v_entry_status) not in ('submitted','pending') then return false; end if;
  update public.supervisor_qr_verifications set consumed_at=now(),decision=p_decision,
    supervisor_name=left(trim(p_supervisor_name),120),supervisor_phone=left(trim(p_supervisor_phone),32),
    supervisor_comment=nullif(left(trim(coalesce(p_comment,'')),1000),''),
    verified_at=now()
  where token_hash=p_token_hash and consumed_at is null and expires_at>now() and otp_verified_at is not null;
  if not found then return false; end if;
  update public.logbook_entries set status=p_decision,reviewer_comment=nullif(left(trim(coalesce(p_comment,'')),1000),'')
  where id=v_entry_id;
  return true;
end; $$;

revoke all on function public.complete_supervisor_qr_verification(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.complete_supervisor_qr_verification(text,text,text,text,text) to service_role;
