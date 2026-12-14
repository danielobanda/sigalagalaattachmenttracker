-- One reusable workplace-supervisor QR per student placement, valid for the full fixed attachment period.
create table if not exists public.supervisor_placement_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null unique references public.placements(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  token_hash text not null unique,
  token_value text not null,
  created_by uuid not null references auth.users(id),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.supervisor_placement_qr_tokens enable row level security;
revoke all on public.supervisor_placement_qr_tokens from anon, authenticated;
grant all on public.supervisor_placement_qr_tokens to service_role;

create table if not exists public.supervisor_placement_qr_reviews (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.supervisor_placement_qr_tokens(id) on delete cascade,
  logbook_entry_id uuid not null references public.logbook_entries(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  decision text not null check (decision in ('approved','rejected')),
  supervisor_name text not null,
  supervisor_phone text not null,
  supervisor_comment text,
  reviewed_at timestamptz not null default now(),
  unique (logbook_entry_id)
);
alter table public.supervisor_placement_qr_reviews enable row level security;
revoke all on public.supervisor_placement_qr_reviews from anon, authenticated;
grant all on public.supervisor_placement_qr_reviews to service_role;

create or replace function public.enforce_three_month_attachment_period()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.start_date is not null then
    new.end_date := (new.start_date + interval '3 months' - interval '1 day')::date;
  elsif new.end_date is not null then
    raise exception 'An attachment end date requires a start date.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_enforce_three_month_attachment_period on public.placements;
create trigger trg_enforce_three_month_attachment_period
before insert or update of start_date, end_date on public.placements
for each row execute function public.enforce_three_month_attachment_period();
update public.placements
set end_date = (start_date + interval '3 months' - interval '1 day')::date
where start_date is not null and end_date is distinct from (start_date + interval '3 months' - interval '1 day')::date;

create or replace function public.enforce_logbook_entry_within_attachment_period()
returns trigger language plpgsql set search_path = public as $$
declare v_start date; v_end date;
begin
  if new.placement_id is null then raise exception 'A logbook entry must be linked to an attachment placement.'; end if;
  select start_date,end_date into v_start,v_end from public.placements
    where id=new.placement_id and student_id=new.student_id;
  if not found or v_start is null or v_end is null then
    raise exception 'A valid three-month student placement is required before recording learning.';
  end if;
  if new.entry_date < v_start or new.entry_date > v_end then
    raise exception 'Logbook dates must fall within the approved three-month attachment period (% to %).',v_start,v_end;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_enforce_logbook_entry_within_attachment_period on public.logbook_entries;
create trigger trg_enforce_logbook_entry_within_attachment_period
before insert or update of student_id,placement_id,entry_date on public.logbook_entries
for each row execute function public.enforce_logbook_entry_within_attachment_period();

create or replace function public.complete_supervisor_placement_qr_review(
  p_token_hash text,p_logbook_entry_id uuid,p_decision text,p_supervisor_name text,p_supervisor_phone text,p_comment text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare v_token public.supervisor_placement_qr_tokens%rowtype; v_entry public.logbook_entries%rowtype; v_contact public.student_placement_confirmations%rowtype;
begin
  if p_decision not in ('approved','rejected') then return false; end if;
  select * into v_token from public.supervisor_placement_qr_tokens
    where token_hash=p_token_hash and revoked_at is null and expires_at>now() for update;
  if not found then return false; end if;
  select * into v_entry from public.logbook_entries
    where id=p_logbook_entry_id and student_id=v_token.student_id and placement_id=v_token.placement_id for update;
  if not found or lower(v_entry.status::text) not in ('submitted','pending') then return false; end if;
  select * into v_contact from public.student_placement_confirmations
    where student_id=v_token.student_id and placement_id=v_token.placement_id
      and institution_verified_at is not null and company_contact_name=p_supervisor_name and company_contact_phone=p_supervisor_phone
    order by created_at desc limit 1;
  if not found then return false; end if;
  insert into public.supervisor_placement_qr_reviews(token_id,logbook_entry_id,student_id,decision,supervisor_name,supervisor_phone,supervisor_comment)
  values(v_token.id,v_entry.id,v_entry.student_id,p_decision,left(trim(p_supervisor_name),120),left(trim(p_supervisor_phone),32),nullif(left(trim(coalesce(p_comment,'')),1000),''));
  update public.logbook_entries set status=p_decision,reviewer_comment=nullif(left(trim(coalesce(p_comment,'')),1000),''),reviewed_at=now() where id=v_entry.id;
  return true;
exception when unique_violation then return false;
end;
$$;
revoke all on function public.complete_supervisor_placement_qr_review(text,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.complete_supervisor_placement_qr_review(text,uuid,text,text,text,text) to service_role;
