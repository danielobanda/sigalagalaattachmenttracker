-- Remove the paid SMS OTP dependency. Keep college-verified contact matching,
-- single-use QR tokens, expiry checks and atomic logbook status updates.
drop function if exists public.verify_supervisor_qr_otp(text,text);

create or replace function public.complete_supervisor_qr_verification(
  p_token_hash text,
  p_decision text,
  p_supervisor_name text,
  p_supervisor_phone text,
  p_comment text default null
)
returns boolean
language plpgsql
security definer
set search_path=public
as $$
declare
  v_entry_id uuid;
  v_entry_status text;
begin
  if p_decision not in ('approved','rejected') then return false; end if;

  select q.logbook_entry_id into v_entry_id
  from public.supervisor_qr_verifications q
  join public.logbook_entries e on e.id=q.logbook_entry_id
  join public.student_placement_confirmations c
    on c.placement_id=e.placement_id and c.student_id=e.student_id
  where q.token_hash=p_token_hash
    and q.consumed_at is null
    and q.expires_at>now()
    and c.institution_verified_at is not null
    and c.company_contact_name=p_supervisor_name
    and c.company_contact_phone=p_supervisor_phone
  for update of q;

  if v_entry_id is null then return false; end if;

  select status into v_entry_status
  from public.logbook_entries where id=v_entry_id for update;

  if v_entry_status is null or lower(v_entry_status) not in ('submitted','pending') then
    return false;
  end if;

  update public.supervisor_qr_verifications
  set consumed_at=now(),
      decision=p_decision,
      supervisor_name=left(trim(p_supervisor_name),120),
      supervisor_phone=left(trim(p_supervisor_phone),32),
      supervisor_comment=nullif(left(trim(coalesce(p_comment,'')),1000),''),
      verified_at=now()
  where token_hash=p_token_hash
    and consumed_at is null
    and expires_at>now();

  if not found then return false; end if;

  update public.logbook_entries
  set status=p_decision,
      reviewer_comment=nullif(left(trim(coalesce(p_comment,'')),1000),'')
  where id=v_entry_id;

  return true;
end;
$$;

revoke all on function public.complete_supervisor_qr_verification(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.complete_supervisor_qr_verification(text,text,text,text,text) to service_role;

alter table public.supervisor_qr_verifications
  drop column if exists otp_hash,
  drop column if exists otp_expires_at,
  drop column if exists otp_attempts,
  drop column if exists otp_verified_at,
  drop column if exists otp_last_sent_at,
  drop column if exists otp_send_count,
  drop column if exists otp_window_started_at,
  drop column if exists otp_total_sends;
