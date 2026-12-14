-- Permit ILO officers to review institution-wide attachment placements.
-- Admin retains full access; ILO receives only the read and verification
-- permissions required by the Attachment Office workflow.

alter table public.staff_account_bootstrap_tokens
  drop constraint if exists staff_account_bootstrap_tokens_role_check;

alter table public.staff_account_bootstrap_tokens
  add constraint staff_account_bootstrap_tokens_role_check
  check (role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo'));

create or replace function public.reserve_staff_account_bootstrap(p_email text, p_token text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_email is null or length(trim(p_email)) = 0
     or p_token is null or length(p_token) < 32
     or p_role not in ('hod', 'supervisor', 'industrial_supervisor', 'ilo') then
    raise exception 'Invalid staff account reservation';
  end if;

  insert into public.staff_account_bootstrap_tokens(email, token, role, expires_at)
  values (lower(trim(p_email)), p_token, p_role, pg_catalog.now() + interval '10 minutes')
  on conflict (email) do update
    set token = excluded.token, role = excluded.role, expires_at = excluded.expires_at;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
  requested_name text;
  requested_role text;
  bootstrap_authorized boolean := false;
  bootstrap_staff_role text;
begin
  requested_username := nullif(trim(new.raw_user_meta_data->>'username'), '');
  requested_name := nullif(trim(new.raw_user_meta_data->>'full_name'), '');
  requested_role := nullif(new.raw_app_meta_data->>'portal_role', '');

  if requested_username is null then
    raise exception 'A portal username is required' using errcode = '23514';
  end if;
  if requested_name is null then requested_name := requested_username; end if;

  if new.email is not null and nullif(new.raw_user_meta_data->>'bootstrap_token', '') is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('sigalagala_initial_admin_bootstrap'));
    delete from public.initial_admin_bootstrap_tokens t
    where t.email = lower(trim(new.email))
      and t.token = new.raw_user_meta_data->>'bootstrap_token'
      and t.expires_at > pg_catalog.now()
      and not exists (select 1 from public.profiles)
    returning true into bootstrap_authorized;
  end if;

  if coalesce(bootstrap_authorized, false) or requested_role = 'admin' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('sigalagala_initial_admin_bootstrap'));
    if exists (select 1 from public.profiles) then
      raise exception 'Initial administrator setup has already been completed' using errcode = '23505';
    end if;
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, 'admin');
    return new;
  end if;

  if new.email is not null and nullif(new.raw_user_meta_data->>'staff_bootstrap_token', '') is not null then
    delete from public.staff_account_bootstrap_tokens t
    where t.email = lower(trim(new.email))
      and t.token = new.raw_user_meta_data->>'staff_bootstrap_token'
      and t.expires_at > pg_catalog.now()
    returning t.role into bootstrap_staff_role;
  end if;

  if bootstrap_staff_role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo') then
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, bootstrap_staff_role::public.portal_role);
    return new;
  end if;

  if requested_role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo') then
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, requested_role::public.portal_role);
    return new;
  end if;

  if requested_role is not null and requested_role <> 'student' then
    raise exception 'Invalid portal role' using errcode = '23514';
  end if;

  if new.email is null or not exists (
    select 1 from public.students s
    where lower(trim(s.admission_number)) = lower(trim(requested_username))
      and lower(trim(coalesce(s.email, ''))) = lower(trim(new.email))
      and s.profile_id is null
  ) then
    raise exception 'Registration must match a student record already registered by the institution' using errcode = '23514';
  end if;

  insert into public.profiles(id, username, full_name, contact_email, role)
  values (new.id, requested_username, requested_name, new.email, 'student');

  update public.students
  set profile_id = new.id
  where lower(trim(admission_number)) = lower(trim(requested_username))
    and lower(trim(coalesce(email, ''))) = lower(trim(new.email))
    and profile_id is null;

  if not found then
    raise exception 'Student record could not be linked' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ILO officers can read the institution-wide student and placement register
-- needed to validate student-submitted placements.
create or replace function private.can_access_student(target_student uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select private.current_role() in ('admin','ilo')
    or (private.current_role()='hod' and exists(
      select 1 from public.students s
      join public.profiles me on me.id=(select auth.uid())
      where s.id=target_student and s.department_id=me.department_id
    ))
    or (private.current_role() in ('supervisor','industrial_supervisor') and exists(
      select 1 from public.placements pl
      where pl.student_id=target_student
        and (pl.academic_supervisor_id=(select auth.uid()) or pl.industrial_supervisor_id=(select auth.uid()))
    ))
    or target_student=private.current_student_id()
$$;

-- ILO verification is limited to the placement confirmation fields and the
-- audited verification RPC; this policy does not grant account administration.
drop policy if exists "authorized college staff verify placement confirmations" on public.student_placement_confirmations;
drop policy if exists "authorized staff verify placement confirmations" on public.student_placement_confirmations;
create policy "authorized college staff verify placement confirmations"
on public.student_placement_confirmations for update to authenticated
using (
  private.current_role() in ('admin','hod','ilo')
  and private.can_access_student(student_id)
)
with check (
  private.current_role() in ('admin','hod','ilo')
  and private.can_access_student(student_id)
);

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
    where id = p_actor_id and role in ('admin','ilo') and is_active = true
  ) then
    raise exception 'An active ILO officer or administrator is required.';
  end if;

  select * into v_confirmation
  from public.student_placement_confirmations
  where id = p_confirmation_id and placement_id = p_placement_id
  for update;

  if not found then raise exception 'Supervisor submission not found for this placement.'; end if;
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
    set institution_verified_at = now(), verified_by = p_actor_id,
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
