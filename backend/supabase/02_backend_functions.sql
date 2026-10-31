-- =====================================================================
-- Namma Ooru · backend helper functions (run ONCE after schema.sql)
-- Supabase → SQL Editor → paste → Run. Safe to re-run.
-- Only the backend (service_role key) can call these.
-- =====================================================================

-- Submit a DRAFT in one safe step: gives a reference number (kept if the
-- application was returned and reopened), locks it, and logs it.
-- Returns 0 rows if the application is not a draft of this owner.
create or replace function public.submit_application(p_app uuid, p_owner uuid, p_status text)
returns table (id uuid, ref_no text, status text, submitted_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('submitted', 'pack_ready') then
    raise exception 'bad status %', p_status;
  end if;
  return query
  update public.applications a
     set ref_no       = coalesce(a.ref_no, 'NO-2026-' || lpad(nextval('public.ref_seq')::text, 5, '0')),
         status       = p_status,
         declaration  = true,
         submitted_at = now(),
         decided_at   = null,
         decided_by   = null
   where a.id = p_app and a.owner_id = p_owner and a.status = 'draft'
  returning a.id, a.ref_no, a.status, a.submitted_at;
end $$;

-- Save ONE answer field without overwriting the others
-- (two family members editing the same draft on two phones never wipe each other's fields).
create or replace function public.set_answer(p_app uuid, p_owner uuid, p_field text, p_value jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  update public.applications a
     set answers = coalesce(a.answers, '{}'::jsonb) || jsonb_build_object(p_field, p_value)
   where a.id = p_app and a.owner_id = p_owner and a.status = 'draft'
  returning a.answers into result;
  return result;  -- null = not a draft of this owner
end $$;

revoke all on function public.submit_application(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.set_answer(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_application(uuid, uuid, text) to service_role;
grant execute on function public.set_answer(uuid, uuid, text, jsonb) to service_role;
