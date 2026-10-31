-- =====================================================================
-- Namma Ooru · roles + departments (super admin → admin → officer → resident)
-- Run ONCE in Supabase → SQL Editor (after 01 and 02). Safe to re-run.
-- Run this BEFORE deploying the backend that uses departments.
-- =====================================================================

-- ---------- 1. Departments (one per local body) ----------
create table if not exists public.departments (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 2 and 80),
  district    text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
-- the first department, so existing data keeps working
insert into public.departments (id, name, district)
values ('00000000-0000-0000-0000-0000000000d1', 'Demo Panchayat', 'Karur')
on conflict (id) do nothing;

-- ---------- 2. Roles on profiles ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('villager', 'panchayat', 'admin', 'superadmin'));      -- panchayat = officer
alter table public.profiles add column if not exists department_id uuid references public.departments(id);
alter table public.profiles add column if not exists active boolean not null default true;
-- existing officers belong to the demo department
update public.profiles set department_id = '00000000-0000-0000-0000-0000000000d1'
 where role in ('panchayat', 'admin') and department_id is null;

-- ---------- 3. Every application belongs to a department ----------
alter table public.applications add column if not exists department_id uuid references public.departments(id)
  default '00000000-0000-0000-0000-0000000000d1';
update public.applications set department_id = '00000000-0000-0000-0000-0000000000d1' where department_id is null;
create index if not exists applications_dept_idx on public.applications (department_id, status, submitted_at);

-- ---------- 4. Helper functions (used by row-level security) ----------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active;
$$;
create or replace function public.my_department() returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from public.profiles where id = auth.uid() and active;
$$;
create or replace function public.is_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'panchayat', false);
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false);
$$;
create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'superadmin', false);
$$;

-- ---------- 5. Row-level security: staff see only their own department ----------
alter table public.departments enable row level security;
drop policy if exists departments_read on public.departments;
create policy departments_read on public.departments for select
  using (public.is_superadmin() or id = public.my_department());

drop policy if exists profiles_staff_read on public.profiles;
create policy profiles_staff_read on public.profiles for select
  using (public.is_superadmin() or (public.is_admin() and department_id = public.my_department()));

drop policy if exists apps_officer_select on public.applications;
create policy apps_officer_select on public.applications for select
  using (status <> 'draft' and (public.is_superadmin()
         or ((public.is_officer() or public.is_admin()) and department_id = public.my_department())));

drop policy if exists docs_officer_select on public.documents;
create policy docs_officer_select on public.documents for select
  using (public.is_superadmin() or exists (
    select 1 from public.applications a
     where a.id = documents.application_id and a.department_id = public.my_department()
       and (public.is_officer() or public.is_admin())));

drop policy if exists audit_officer on public.audit_log;
create policy audit_officer on public.audit_log for select
  using (public.is_superadmin() or exists (
    select 1 from public.applications a
     where a.id = audit_log.application_id and a.department_id = public.my_department()
       and (public.is_officer() or public.is_admin())));

-- =====================================================================
-- AFTER RUNNING: make YOURSELF the super admin (one time).
-- 1. Authentication → Users → Add user (your email + a strong password, Auto Confirm).
-- 2. Copy its UID and run:
--    update public.profiles set role = 'superadmin', department_id = null where id = '<your uid>';
-- Then log in at  <app>/#/superadmin  and create departments, admins and officers from the screen.
-- =====================================================================
