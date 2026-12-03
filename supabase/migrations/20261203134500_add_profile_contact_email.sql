alter table public.profiles add column if not exists contact_email text;
create index if not exists profiles_username_lower_idx on public.profiles(lower(username));

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path=''
as $$
declare requested_username text; requested_name text;
begin
 requested_username:=nullif(trim(new.raw_user_meta_data->>'username'),'');
 requested_name:=nullif(trim(new.raw_user_meta_data->>'full_name'),'');
 if requested_username is null then requested_username:=split_part(new.email,'@',1); end if;
 if requested_name is null then requested_name:=requested_username; end if;
 insert into public.profiles(id,username,full_name,contact_email,role)
 values(new.id,requested_username,requested_name,new.email,'student')
 on conflict(id) do update set contact_email=excluded.contact_email;
 return new;
end; $$;
