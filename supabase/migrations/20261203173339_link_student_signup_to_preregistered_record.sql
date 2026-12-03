-- Public registration is student-only and must match an institutionally pre-registered
-- student by admission number AND email. Staff roles are assigned only from trusted
-- app_metadata set by an administrator through the Auth Admin API.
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

  if requested_role in ('admin', 'hod', 'supervisor', 'industrial_supervisor') then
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
