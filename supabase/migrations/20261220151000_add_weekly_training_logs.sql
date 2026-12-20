-- Additive weekly training log. Existing attendance and daily logbook tables remain untouched.
create table public.weekly_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  placement_id uuid not null references public.placements(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  entry_date date not null,
  time_in time,
  time_out time,
  activity text not null,
  learnings text,
  challenges text,
  student_confirmed boolean not null default false,
  supervisor_comment text,
  supervisor_name text,
  supervisor_latitude double precision,
  supervisor_longitude double precision,
  supervisor_location_accuracy numeric,
  location_verified_at timestamptz,
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected')),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, placement_id, entry_date),
  check (time_out is null or time_in is null or time_out > time_in)
);

create index weekly_logs_student_week_idx on public.weekly_logs(student_id, placement_id, week_number, entry_date);
create index weekly_logs_status_idx on public.weekly_logs(status, placement_id);

alter table public.weekly_logs enable row level security;
grant select, insert, update on public.weekly_logs to authenticated;
revoke all on public.weekly_logs from anon;

create policy "Students read own weekly logs"
on public.weekly_logs for select to authenticated
using (exists (
  select 1 from public.students s
  where s.id = weekly_logs.student_id and s.profile_id = (select auth.uid())
));

create policy "Students create own weekly drafts"
on public.weekly_logs for insert to authenticated
with check (
  status = 'draft'
  and exists (
    select 1 from public.students s
    where s.id = weekly_logs.student_id and s.profile_id = (select auth.uid())
  )
  and exists (
    select 1 from public.placements p
    where p.id = weekly_logs.placement_id and p.student_id = weekly_logs.student_id
  )
);

create policy "Students edit own unsubmitted weekly logs"
on public.weekly_logs for update to authenticated
using (
  status in ('draft','rejected')
  and exists (
    select 1 from public.students s
    where s.id = weekly_logs.student_id and s.profile_id = (select auth.uid())
  )
)
with check (
  status in ('draft','rejected')
  and exists (
    select 1 from public.students s
    where s.id = weekly_logs.student_id and s.profile_id = (select auth.uid())
  )
  and exists (
    select 1 from public.placements p
    where p.id = weekly_logs.placement_id and p.student_id = weekly_logs.student_id
  )
);

create policy "Institution staff read scoped weekly logs"
on public.weekly_logs for select to authenticated
using (
  private.current_role() in ('admin','ilo')
  or (
    private.current_role() in ('hod','dilo')
    and exists (
      select 1 from public.students s
      where s.id = weekly_logs.student_id
        and s.department_id = (select private.current_department_id())
    )
  )
  or exists (
    select 1 from public.placements p
    where p.id = weekly_logs.placement_id
      and p.academic_supervisor_id = (select auth.uid())
  )
);

create or replace function public.set_weekly_log_period()
returns trigger language plpgsql set search_path = public as $$
declare
  v_start date;
  v_end date;
  v_week integer;
  v_status text;
begin
  select p.start_date, p.end_date, p.status::text into v_start, v_end, v_status
  from public.placements p
  where p.id = new.placement_id and p.student_id = new.student_id;

  if not found or v_start is null or v_end is null or v_status not in ('active','completed') then
    raise exception 'An institution-approved active placement with dates is required.';
  end if;
  if new.entry_date < v_start or new.entry_date > v_end then
    raise exception 'The log date must fall within the approved attachment period.';
  end if;

  v_week := least(12, floor((new.entry_date - v_start)::numeric / 7)::integer + 1);
  if v_week < 1 then
    raise exception 'This date is outside the 12-week digital logbook period.';
  end if;
  new.week_number := v_week;
  if coalesce(auth.jwt() ->> 'role', '') = 'authenticated' and exists (
    select 1 from public.weekly_logs wl
    where wl.student_id = new.student_id and wl.placement_id = new.placement_id
      and wl.week_number = v_week and wl.status in ('submitted','approved')
      and (tg_op = 'INSERT' or wl.id <> new.id)
  ) then
    raise exception 'This week has already been submitted or approved and is locked.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_set_weekly_log_period on public.weekly_logs;
create trigger trg_set_weekly_log_period
before insert or update
on public.weekly_logs
for each row execute function public.set_weekly_log_period();

create or replace function public.prevent_weekly_log_student_review_changes()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'authenticated' then
    if old.status in ('submitted','approved') then
      raise exception 'Submitted or approved weekly logs cannot be edited by students.';
    end if;
    if new.status not in ('draft','rejected') then
      raise exception 'Students may only save draft or corrected rejected entries.';
    end if;
    new.supervisor_comment := old.supervisor_comment;
    new.supervisor_name := old.supervisor_name;
    new.supervisor_latitude := old.supervisor_latitude;
    new.supervisor_longitude := old.supervisor_longitude;
    new.supervisor_location_accuracy := old.supervisor_location_accuracy;
    new.location_verified_at := old.location_verified_at;
    new.reviewed_at := old.reviewed_at;
    new.submitted_at := old.submitted_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_weekly_log_student_review_changes on public.weekly_logs;
create trigger trg_prevent_weekly_log_student_review_changes
before update on public.weekly_logs
for each row execute function public.prevent_weekly_log_student_review_changes();
