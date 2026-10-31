-- =====================================================================
-- Namma Ooru · Supabase schema  (run at HOUR 0, not before)
-- Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

-- ---------- 1. Profiles (role per login) ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  role          text not null default 'villager' check (role in ('villager','panchayat')),
  panchayat_id  text not null default 'demo-panchayat',
  display_name  text,
  created_at    timestamptz not null default now()
);

-- auto-create a villager profile for every new login
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.phone, new.email))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'panchayat');
$$;

-- ---------- 2. Family members on one phone (PIN hashed by the backend) ----------
create table if not exists public.members (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  display_name   text not null check (length(display_name) between 1 and 60),
  lang           text not null default 'ta' check (lang in ('ta','en')),
  pin_hash       text not null,            -- bcrypt hash, NEVER the PIN
  failed_tries   int  not null default 0,
  locked_until   timestamptz,
  created_at     timestamptz not null default now()
);

-- ---------- 3. Applications ----------
create sequence if not exists public.ref_seq start 112;
create table if not exists public.applications (
  id             uuid primary key default gen_random_uuid(),
  ref_no         text unique,
  owner_id       uuid not null references auth.users(id) on delete cascade,
  member_id      uuid references public.members(id) on delete set null,
  service_id     text not null,
  status         text not null default 'draft'
                 check (status in ('draft','submitted','pack_ready','approved','returned')),
  answers        jsonb not null default '{}'::jsonb,
  check_result   jsonb,
  declaration    boolean not null default false,
  reason_code    text,
  officer_note   text,
  created_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  decided_at     timestamptz,
  decided_by     uuid references auth.users(id)
);
create index if not exists applications_inbox_idx on public.applications (status, submitted_at);

-- ---------- 4. Documents (photo itself lives in the private bucket) ----------
create table if not exists public.documents (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications(id) on delete cascade,
  owner_id        uuid not null references auth.users(id) on delete cascade,
  doc_type        text not null,
  storage_path    text not null,           -- {owner_id}/{application_id}/{uuid}.jpg
  quality         jsonb,                   -- {blur, brightness, glare}
  phash           text,                    -- 64-bit difference hash (hex)
  extracted       jsonb,                   -- masked fields only
  provider        text check (provider in ('sarvam','gemini')),
  duplicate_flag  boolean not null default false,
  created_at      timestamptz not null default now()
);

-- ---------- 5. Return reasons (spoken to the villager) ----------
create table if not exists public.return_reasons (
  code     text primary key,
  text_ta  text not null,
  text_en  text not null
);
insert into public.return_reasons (code, text_ta, text_en) values
  ('DOC_UNCLEAR',   'ஆவணப் புகைப்படம் தெளிவாக இல்லை. மீண்டும் படம் எடுக்கவும்.', 'Document photo is not clear. Please take it again.'),
  ('NAME_MISMATCH', 'ஆவணங்களில் பெயர் வேறுபடுகிறது. முதலில் திருத்தவும்.',        'Name differs across documents. Please correct it first.'),
  ('DOC_MISSING',   'தேவையான ஆவணம் இல்லை.',                                       'A required document is missing.'),
  ('VISIT_OFFICE',  'அசல் ஆவணங்களுடன் ஊராட்சி அலுவலகத்திற்கு வரவும்.',            'Please visit the panchayat office with original documents.')
on conflict (code) do nothing;

-- ---------- 6. Audit log ----------
create table if not exists public.audit_log (
  id              bigserial primary key,
  application_id  uuid references public.applications(id) on delete cascade,
  actor_id        uuid references auth.users(id),
  action          text not null,           -- created / submitted / approved / returned / photo_deleted
  detail          jsonb,
  at              timestamptz not null default now()
);

-- =====================================================================
-- ROW-LEVEL SECURITY: villager A can never see villager B
-- =====================================================================
alter table public.profiles       enable row level security;
alter table public.members        enable row level security;
alter table public.applications   enable row level security;
alter table public.documents      enable row level security;
alter table public.return_reasons enable row level security;
alter table public.audit_log      enable row level security;

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select using (id = auth.uid());

drop policy if exists members_own on public.members;
create policy members_own on public.members for select using (owner_id = auth.uid());
-- members are created / unlocked only through the backend (PIN hashing), so no client insert policy

drop policy if exists apps_villager_select on public.applications;
create policy apps_villager_select on public.applications for select using (owner_id = auth.uid());
drop policy if exists apps_officer_select on public.applications;
create policy apps_officer_select on public.applications for select
  using (public.is_officer() and status <> 'draft');
-- all writes to applications go through the backend

drop policy if exists docs_villager_select on public.documents;
create policy docs_villager_select on public.documents for select using (owner_id = auth.uid());
drop policy if exists docs_officer_select on public.documents;
create policy docs_officer_select on public.documents for select using (public.is_officer());

drop policy if exists reasons_read on public.return_reasons;
create policy reasons_read on public.return_reasons for select using (auth.role() = 'authenticated');

drop policy if exists audit_officer on public.audit_log;
create policy audit_officer on public.audit_log for select using (public.is_officer());

-- =====================================================================
-- STORAGE: private bucket, each villager uploads only into their own folder
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists docs_upload_own on storage.objects;
create policy docs_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists docs_read_own on storage.objects;
create policy docs_read_own on storage.objects for select to authenticated
  using (bucket_id = 'documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_officer()));

-- =====================================================================
-- AFTER RUNNING (dashboard clicks, 3 minutes):
-- 1. Authentication → Providers → Phone: enable; add TEST phone numbers with a fixed OTP
--    (e.g. 919000000001 → 123456) so no SMS provider is needed for the demo.
-- 2. Authentication → Users → Add user (email + password) for the officer, then run:
--      update public.profiles set role = 'panchayat' where id = '<officer user id>';
-- 3. Project Settings → API: copy URL + anon key (frontend) and service_role key (BACKEND .env ONLY).
-- =====================================================================
