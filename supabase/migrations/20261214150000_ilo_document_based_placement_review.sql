-- Align ILO placement decisions with document-based institutional review.
alter table public.placement_verification_audit
  alter column contact_method drop not null,
  alter column contact_outcome drop not null,
  alter column contacted_at drop not null;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.placement_verification_audit'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%contact_method%'
        or pg_get_constraintdef(oid) ilike '%contact_outcome%')
  loop
    execute format('alter table public.placement_verification_audit drop constraint %I', c.conname);
  end loop;
end $$;

create or replace function public.record_placement_verification(
  p_placement_id uuid, p_confirmation_id uuid, p_decision text,
  p_contact_method text, p_contact_outcome text, p_contacted_at timestamptz,
  p_employer_contact_name text, p_employer_contact_phone text, p_notes text, p_actor_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_confirmation public.student_placement_confirmations%rowtype;
begin
  if p_decision not in ('approve','reject') or length(trim(coalesce(p_notes,''))) < 5 then
    raise exception 'Add a review note of at least five characters.';
  end if;
  if not exists (select 1 from public.profiles where id=p_actor_id and role in ('admin','ilo') and is_active=true) then
    raise exception 'An active ILO officer or administrator is required.';
  end if;
  select * into v_confirmation from public.student_placement_confirmations
  where id=p_confirmation_id and placement_id=p_placement_id for update;
  if not found then raise exception 'Placement submission not found.'; end if;
  if v_confirmation.institution_verified_at is not null then
    raise exception 'This placement has already been reviewed and approved.';
  end if;
  insert into public.placement_verification_audit (
    placement_id,confirmation_id,decision,contact_method,contact_outcome,contacted_at,
    employer_contact_name,employer_contact_phone,notes,verified_by
  ) values (p_placement_id,p_confirmation_id,p_decision,null,null,null,null,null,trim(p_notes),p_actor_id);
  if p_decision='approve' then
    update public.student_placement_confirmations set institution_verified_at=now(),verified_by=p_actor_id,
      verification_comment=trim(p_notes) where id=p_confirmation_id;
    update public.placements set status='active' where id=p_placement_id;
  else
    update public.student_placement_confirmations set verification_comment=trim(p_notes) where id=p_confirmation_id;
    update public.placements set status='rejected' where id=p_placement_id;
  end if;
  return jsonb_build_object('ok',true,'status',case when p_decision='approve' then 'active' else 'rejected' end);
end;
$$;
revoke all on function public.record_placement_verification(uuid,uuid,text,text,text,timestamptz,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.record_placement_verification(uuid,uuid,text,text,text,timestamptz,text,text,text,uuid) to service_role;
