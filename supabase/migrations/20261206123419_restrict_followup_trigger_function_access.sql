-- Trigger-only helper must not be callable through the exposed public schema.
revoke all on function public.schedule_industry_followups_for_verified_placement() from public,anon,authenticated;