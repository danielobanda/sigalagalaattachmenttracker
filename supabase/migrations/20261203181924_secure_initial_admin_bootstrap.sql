-- Prevent concurrent first-admin bootstrap requests from creating multiple
-- administrators. The transaction-scoped advisory lock serializes this check.
-- Staff roles continue to be sourced only from trusted app_metadata.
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
begin
  requested_username := nullif(trim(new.raw_user_meta_data->>'username'), '');
  requested_name := nullif(trim(new.raw_user_meta_data->>'full_name'), '');
  requested_role := nullif(new.raw_app_meta_data->>'portal_role', '');

  if requested_username is null then
    raise exception 'A portal username is required' using errcode = '23514';
  end if;

  if requested_name is null then
    requested_name := requested_username;
  end if;

  if requested_role = 'admin' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('sigalagala_initial_admin_bootstrap'));
    if exists (select 1 from public.profiles) then
      raise exception 'Initial administrator setup has already been completed' using errcode = '23505';
    end if;
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, 'admin');
    return new;
  end if;

  if requested_role in ('hod', 'supervisor', 'industrial_supervisor') then
    insert into public.profiles(id, username, full_name, contact_email, role)
    values (new.id, requested_username, requested_name, new.email, requested_role::public.portal_role);
    return new;
  end if;

  if requested_role is not null and requested_role <> 'student' then
    raise exception 'Invalid portal role' using errcode = '23514';
  end if;

  if new.email is null or not exists (
    select 1
    from public.students s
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

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
