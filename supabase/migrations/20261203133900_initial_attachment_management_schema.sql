-- Applied to project mieldblztvqghbdmnviy on 2026-12-03.
-- Reproducible baseline for the Sigalagala Attachment Tracker.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create type public.portal_role as enum ('student','supervisor','hod','industrial_supervisor','admin');
create type public.record_status as enum ('draft','submitted','approved','rejected');

create table public.departments (id uuid primary key default gen_random_uuid(),name text not null unique,code text unique,created_at timestamptz not null default now());
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade,username text not null unique,full_name text not null,role public.portal_role not null default 'student',department_id uuid references public.departments(id) on delete set null,phone text,is_active boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),constraint username_format check(length(trim(username)) between 3 and 80));
create table public.students (id uuid primary key default gen_random_uuid(),profile_id uuid unique references public.profiles(id) on delete set null,admission_number text not null unique,full_name text not null,department_id uuid references public.departments(id) on delete set null,course text,academic_year text,phone text,email text,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.organizations (id uuid primary key default gen_random_uuid(),name text not null,postal_address text,physical_address text,contact_person text,contact_email text,contact_phone text,created_at timestamptz not null default now());
create table public.placements (id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students(id) on delete cascade,organization_id uuid not null references public.organizations(id) on delete restrict,academic_year text not null,start_date date,end_date date,academic_supervisor_id uuid references public.profiles(id) on delete set null,industrial_supervisor_id uuid references public.profiles(id) on delete set null,status text not null default 'pending' check(status in ('pending','active','completed','cancelled')),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create unique index placements_one_active_per_student on public.placements(student_id) where status in ('pending','active');
create table public.logbook_entries (id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students(id) on delete cascade,placement_id uuid references public.placements(id) on delete set null,entry_date date not null default current_date,tasks text not null,skills text[] not null default '{}',learning_reflection text,status public.record_status not null default 'draft',reviewer_id uuid references public.profiles(id) on delete set null,reviewer_comment text,reviewed_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),constraint logbook_tasks_nonempty check(length(trim(tasks))>0));
create index logbook_student_date_idx on public.logbook_entries(student_id,entry_date desc);
create table public.assessments (id uuid primary key default gen_random_uuid(),placement_id uuid not null references public.placements(id) on delete cascade,assessor_id uuid references public.profiles(id) on delete set null,assessment_type text not null,score numeric(5,2) check(score>=0 and score<=100),comments text,assessed_at timestamptz,created_at timestamptz not null default now());
create table public.attachment_documents (id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students(id) on delete cascade,placement_id uuid references public.placements(id) on delete set null,uploaded_by uuid not null references public.profiles(id) on delete restrict,bucket_id text not null default 'attachment-documents',object_path text not null unique,original_name text not null,mime_type text not null,size_bytes bigint not null check(size_bytes>0 and size_bytes<=10485760),status public.record_status not null default 'submitted',created_at timestamptz not null default now());
create table public.notifications (id uuid primary key default gen_random_uuid(),recipient_id uuid not null references public.profiles(id) on delete cascade,title text not null,message text not null,read_at timestamptz,created_at timestamptz not null default now());
create index notifications_recipient_created_idx on public.notifications(recipient_id,created_at desc);
create table public.attendance_checkins (id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students(id) on delete cascade,placement_id uuid references public.placements(id) on delete set null,checked_in_at timestamptz not null default now(),latitude double precision,longitude double precision,note text,created_at timestamptz not null default now());
create unique index attendance_one_per_day on public.attendance_checkins(student_id,coalesce(placement_id,'00000000-0000-0000-0000-000000000000'::uuid),((checked_in_at at time zone 'Africa/Nairobi')::date));
create table public.audit_logs (id bigint generated always as identity primary key,actor_id uuid references public.profiles(id) on delete set null,action text not null,entity_table text not null,entity_id text,metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());

create or replace function private.current_role() returns public.portal_role language sql stable security definer set search_path='' as $$ select p.role from public.profiles p where p.id=(select auth.uid()) and p.is_active=true limit 1 $$;
create or replace function private.current_student_id() returns uuid language sql stable security definer set search_path='' as $$ select s.id from public.students s join public.profiles p on p.id=s.profile_id where p.id=(select auth.uid()) and p.is_active=true limit 1 $$;
create or replace function private.can_access_student(target_student uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.current_role()='admin' or (private.current_role()='hod' and exists(select 1 from public.students s join public.profiles me on me.id=(select auth.uid()) where s.id=target_student and s.department_id=me.department_id)) or (private.current_role() in ('supervisor','industrial_supervisor') and exists(select 1 from public.placements pl where pl.student_id=target_student and (pl.academic_supervisor_id=(select auth.uid()) or pl.industrial_supervisor_id=(select auth.uid())))) or target_student=private.current_student_id() $$;
grant execute on all functions in schema private to authenticated;

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.organizations enable row level security;
alter table public.placements enable row level security;
alter table public.logbook_entries enable row level security;
alter table public.assessments enable row level security;
alter table public.attachment_documents enable row level security;
alter table public.notifications enable row level security;
alter table public.attendance_checkins enable row level security;
alter table public.audit_logs enable row level security;

create policy "authenticated users read departments" on public.departments for select to authenticated using(true);
create policy "admins manage departments" on public.departments for all to authenticated using(private.current_role()='admin') with check(private.current_role()='admin');
create policy "profiles read self or authorized" on public.profiles for select to authenticated using(id=(select auth.uid()) or private.current_role()='admin' or (private.current_role()='hod' and department_id=(select department_id from public.profiles me where me.id=(select auth.uid()))) or exists(select 1 from public.placements pl where (pl.academic_supervisor_id=(select auth.uid()) or pl.industrial_supervisor_id=(select auth.uid())) and pl.student_id in(select s.id from public.students s where s.profile_id=profiles.id)));
create policy "users update own safe profile fields" on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()) and role=private.current_role() and department_id=(select department_id from public.profiles me where me.id=(select auth.uid())) and is_active=true);
create policy "admins manage profiles" on public.profiles for all to authenticated using(private.current_role()='admin') with check(private.current_role()='admin');
create policy "students scoped read" on public.students for select to authenticated using(private.can_access_student(id));
create policy "admins and hods manage students" on public.students for all to authenticated using(private.current_role()='admin' or (private.current_role()='hod' and department_id=(select department_id from public.profiles me where me.id=(select auth.uid())))) with check(private.current_role()='admin' or (private.current_role()='hod' and department_id=(select department_id from public.profiles me where me.id=(select auth.uid()))));
create policy "authenticated read organizations" on public.organizations for select to authenticated using(true);
create policy "admins manage organizations" on public.organizations for all to authenticated using(private.current_role()='admin') with check(private.current_role()='admin');
create policy "placements scoped read" on public.placements for select to authenticated using(private.can_access_student(student_id));
create policy "admins and hods manage placements" on public.placements for all to authenticated using(private.current_role()='admin' or (private.current_role()='hod' and exists(select 1 from public.students s where s.id=student_id and s.department_id=(select department_id from public.profiles me where me.id=(select auth.uid()))))) with check(private.current_role()='admin' or (private.current_role()='hod' and exists(select 1 from public.students s where s.id=student_id and s.department_id=(select department_id from public.profiles me where me.id=(select auth.uid())))));
create policy "logbooks scoped read" on public.logbook_entries for select to authenticated using(private.can_access_student(student_id));
create policy "students create own logbooks" on public.logbook_entries for insert to authenticated with check(student_id=private.current_student_id() and status in('draft','submitted'));
create policy "students edit own drafts" on public.logbook_entries for update to authenticated using(student_id=private.current_student_id() and status='draft') with check(student_id=private.current_student_id() and status='draft');
create policy "reviewers update scoped logbooks" on public.logbook_entries for update to authenticated using(private.current_role() in('admin','hod','supervisor','industrial_supervisor') and private.can_access_student(student_id)) with check(private.current_role() in('admin','hod','supervisor','industrial_supervisor') and private.can_access_student(student_id));
create policy "assessments scoped read" on public.assessments for select to authenticated using(exists(select 1 from public.placements pl where pl.id=placement_id and private.can_access_student(pl.student_id)));
create policy "authorized assessors manage assessments" on public.assessments for all to authenticated using(private.current_role() in('admin','hod','supervisor','industrial_supervisor') and exists(select 1 from public.placements pl where pl.id=placement_id and private.can_access_student(pl.student_id))) with check(private.current_role() in('admin','hod','supervisor','industrial_supervisor') and exists(select 1 from public.placements pl where pl.id=placement_id and private.can_access_student(pl.student_id)));
create policy "documents scoped read" on public.attachment_documents for select to authenticated using(private.can_access_student(student_id));
create policy "students upload own documents" on public.attachment_documents for insert to authenticated with check(student_id=private.current_student_id() and uploaded_by=(select auth.uid()));
create policy "users read own notifications" on public.notifications for select to authenticated using(recipient_id=(select auth.uid()));
create policy "users update own notifications" on public.notifications for update to authenticated using(recipient_id=(select auth.uid())) with check(recipient_id=(select auth.uid()));
create policy "admins create notifications" on public.notifications for insert to authenticated with check(private.current_role()='admin');
create policy "attendance scoped read" on public.attendance_checkins for select to authenticated using(private.can_access_student(student_id));
create policy "students create own attendance" on public.attendance_checkins for insert to authenticated with check(student_id=private.current_student_id());
create policy "admins read audit logs" on public.audit_logs for select to authenticated using(private.current_role()='admin');
create policy "authenticated insert own audit logs" on public.audit_logs for insert to authenticated with check(actor_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('attachment-documents','attachment-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy "students upload into own folder" on storage.objects for insert to authenticated with check(bucket_id='attachment-documents' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "authorized users read attachment files" on storage.objects for select to authenticated using(bucket_id='attachment-documents' and exists(select 1 from public.attachment_documents d where d.object_path=name and private.can_access_student(d.student_id)));

create or replace function public.handle_new_auth_user() returns trigger language plpgsql security definer set search_path='' as $$
declare requested_username text; requested_name text;
begin
 requested_username:=nullif(trim(new.raw_user_meta_data->>'username'),'');
 requested_name:=nullif(trim(new.raw_user_meta_data->>'full_name'),'');
 if requested_username is null then requested_username:=split_part(new.email,'@',1); end if;
 if requested_name is null then requested_name:=requested_username; end if;
 insert into public.profiles(id,username,full_name,role) values(new.id,requested_username,requested_name,'student') on conflict(id) do nothing;
 return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();
revoke all on function public.handle_new_auth_user() from public,anon,authenticated;

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end; $$;
create trigger profiles_touch_updated_at before update on public.profiles for each row execute function public.touch_updated_at();
create trigger students_touch_updated_at before update on public.students for each row execute function public.touch_updated_at();
create trigger placements_touch_updated_at before update on public.placements for each row execute function public.touch_updated_at();
create trigger logbooks_touch_updated_at before update on public.logbook_entries for each row execute function public.touch_updated_at();
