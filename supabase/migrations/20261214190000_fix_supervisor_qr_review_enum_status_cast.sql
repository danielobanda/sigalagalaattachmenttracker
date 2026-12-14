create or replace function public.complete_supervisor_placement_qr_review(
  p_token_hash text,
  p_logbook_entry_id uuid,
  p_decision text,
  p_supervisor_name text,
  p_supervisor_phone text,
  p_comment text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token public.supervisor_placement_qr_tokens%rowtype;
  v_entry public.logbook_entries%rowtype;
  v_contact public.student_placement_confirmations%rowtype;
begin
  if p_decision not in ('approved','rejected') then return false; end if;

  select * into v_token
  from public.supervisor_placement_qr_tokens
  where token_hash = p_token_hash and revoked_at is null and expires_at > now()
  for update;
  if not found then return false; end if;

  select * into v_entry
  from public.logbook_entries
  where id = p_logbook_entry_id
    and student_id = v_token.student_id
    and placement_id = v_token.placement_id
  for update;
  if not found or lower(v_entry.status::text) <> 'submitted' then return false; end if;

  select * into v_contact
  from public.student_placement_confirmations
  where student_id = v_token.student_id
    and placement_id = v_token.placement_id
    and institution_verified_at is not null
    and company_contact_name = p_supervisor_name
    and company_contact_phone = p_supervisor_phone
  order by created_at desc
  limit 1;
  if not found then return false; end if;

  insert into public.supervisor_placement_qr_reviews (
    token_id, logbook_entry_id, student_id, decision,
    supervisor_name, supervisor_phone, supervisor_comment
  ) values (
    v_token.id, v_entry.id, v_entry.student_id, p_decision,
    left(trim(p_supervisor_name),120), left(trim(p_supervisor_phone),32),
    nullif(left(trim(coalesce(p_comment,'')),1000),'')
  );

  update public.logbook_entries
  set status = p_decision::public.record_status,
      reviewer_comment = nullif(left(trim(coalesce(p_comment,'')),1000),''),
      reviewed_at = now()
  where id = v_entry.id;

  return true;
exception
  when unique_violation then return false;
end;
$$;

revoke all on function public.complete_supervisor_placement_qr_review(text,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.complete_supervisor_placement_qr_review(text,uuid,text,text,text,text) to service_role;
