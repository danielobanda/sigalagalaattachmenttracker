-- Count both successful and failed OTP attempts to enforce the five-attempt limit.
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
