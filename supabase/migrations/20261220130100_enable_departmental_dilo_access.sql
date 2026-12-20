-- DILO coordinates attachment activity within one assigned department.
-- HOD retains departmental oversight and write authority; DILO is read-only.

alter table public.staff_account_bootstrap_tokens
  drop constraint if exists staff_account_bootstrap_tokens_role_check;
alter table public.staff_account_bootstrap_tokens
  add constraint staff_account_bootstrap_tokens_role_check
  check (role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo', 'dilo'));

create or replace function public.reserve_staff_account_bootstrap(p_email text, p_token text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_email is null or length(trim(p_email)) = 0
     or p_token is null or length(p_token) < 32
     or p_role not in ('hod', 'supervisor', 'industrial_supervisor', 'ilo', 'dilo') then
    raise exception 'Invalid staff account reservation';
  end if;
  insert into public.staff_account_bootstrap_tokens(email, token, role, expires_at)
  values (lower(trim(p_email)), p_token, p_role, pg_catalog.now() + interval '10 minutes')
  on conflict (email) do update
    set token = excluded.token, role = excluded.role, expires_at = excluded.expires_at;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  if bootstrap_staff_role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo', 'dilo') then
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, bootstrap_staff_role::public.portal_role);
    return new;
  end if;
  if requested_role in ('hod', 'supervisor', 'industrial_supervisor', 'ilo', 'dilo') then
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
  update public.students set profile_id = new.id
  where lower(trim(admission_number)) = lower(trim(requested_username))
    and lower(trim(coalesce(email, ''))) = lower(trim(new.email))
    and profile_id is null;
  if not found then
    raise exception 'Student record could not be linked' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function private.can_access_student(target_student uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select
    private.current_role() = 'admin'
    or (
      private.current_role() in ('hod','dilo')
      and exists (
        select 1 from public.students s
        join public.profiles me on me.id = (select auth.uid())
        where s.id = target_student and s.department_id = me.department_id
      )
    )
    or (
      private.current_role() in ('supervisor','industrial_supervisor')
      and exists (
        select 1 from public.placements pl
        where pl.student_id = target_student
          and (pl.academic_supervisor_id = (select auth.uid()) or pl.industrial_supervisor_id = (select auth.uid()))
      )
    )
    or target_student = private.current_student_id()
$$;

drop policy if exists "profiles read self or authorized" on public.profiles;
create policy "profiles read self or authorized"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or private.current_role() = 'admin'
  or (
    private.current_role() in ('hod','dilo')
    and department_id = (select department_id from public.profiles me where me.id = (select auth.uid()))
  )
  or exists (
    select 1 from public.placements pl
    where (pl.academic_supervisor_id = (select auth.uid()) or pl.industrial_supervisor_id = (select auth.uid()))
      and pl.student_id in (select s.id from public.students s where s.profile_id = profiles.id)
  )
);
