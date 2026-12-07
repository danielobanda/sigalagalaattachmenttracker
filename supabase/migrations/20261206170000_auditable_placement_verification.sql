create table if not exists public.placement_verification_audit (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements(id) on delete cascade,
  confirmation_id uuid not null references public.student_placement_confirmations(id) on delete restrict,
  decision text not null check (decision in ('approve','reject')),
  contact_method text not null check (contact_method in ('phone_call','official_email','physical_visit','official_letter','other')),
  contact_outcome text not null check (contact_outcome in ('confirmed','not_reached','details_mismatch','employer_denied','pending')),
  contacted_at timestamptz not null,
  employer_contact_name text,
  employer_contact_phone text,
  notes text not null,
  verified_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists placement_verification_audit_placement_created_idx
  on public.placement_verification_audit (placement_id, created_at desc);

alter table public.placement_verification_audit enable row level security;
revoke all on public.placement_verification_audit from anon, authenticated;
grant all on public.placement_verification_audit to service_role;

create or replace function public.record_placement_verification(
  p_placement_id uuid,
  p_confirmation_id uuid,
  p_decision text,
  p_contact_method text,
  p_contact_outcome text,
  p_contacted_at timestamptz,
  p_employer_contact_name text,
  p_employer_contact_phone text,
  p_notes text,
  p_actor_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_confirmation public.student_placement_confirmations%rowtype;
begin
  if p_decision not in ('approve','reject')
     or p_contact_method not in ('phone_call','official_email','physical_visit','official_letter','other')
     or p_contact_outcome not in ('confirmed','not_reached','details_mismatch','employer_denied','pending')
     or p_contacted_at is null
     or length(trim(coalesce(p_notes,''))) < 5 then
    raise exception 'Complete the employer contact method, outcome, date and notes.';
  end if;

  if p_decision = 'approve' and p_contact_outcome <> 'confirmed' then
    raise exception 'Approval requires an employer contact outcome of confirmed.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_actor_id and role = 'admin' and is_active = true
  ) then
    raise exception 'An active administrator is required.';
  end if;

  select * into v_confirmation
  from public.student_placement_confirmations
  where id = p_confirmation_id and placement_id = p_placement_id
  for update;

  if not found then
    raise exception 'Supervisor submission not found for this placement.';
  end if;

  if v_confirmation.institution_verified_at is not null then
    raise exception 'This placement has already been verified.';
  end if;

  if coalesce(trim(v_confirmation.company_contact_name),'') = ''
     or coalesce(trim(v_confirmation.company_contact_phone),'') = '' then
    raise exception 'Supervisor name and phone are required.';
  end if;

  insert into public.placement_verification_audit (
    placement_id, confirmation_id, decision, contact_method, contact_outcome,
    contacted_at, employer_contact_name, employer_contact_phone, notes, verified_by
  ) values (
    p_placement_id, p_confirmation_id, p_decision, p_contact_method, p_contact_outcome,
    p_contacted_at, nullif(trim(p_employer_contact_name), ''),
    nullif(trim(p_employer_contact_phone), ''), trim(p_notes), p_actor_id
  );

  if p_decision = 'approve' then
    update public.student_placement_confirmations
    set institution_verified_at = now(),
        verified_by = p_actor_id,
        verification_comment = trim(p_notes)
    where id = p_confirmation_id;

    update public.placements set status = 'active' where id = p_placement_id;
  else
    update public.student_placement_confirmations
    set verification_comment = trim(p_notes)
    where id = p_confirmation_id;

    update public.placements set status = 'rejected' where id = p_placement_id;
  end if;

  return jsonb_build_object('ok', true, 'status', case when p_decision = 'approve' then 'active' else 'rejected' end);
end;
$$;

revoke all on function public.record_placement_verification(uuid,uuid,text,text,text,timestamptz,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.record_placement_verification(uuid,uuid,text,text,text,timestamptz,text,text,text,uuid) to service_role;
