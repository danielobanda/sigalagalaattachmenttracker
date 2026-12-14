-- Placement verification records rejected submissions as "rejected" so students can correct
-- and resubmit them. The original placements.status CHECK constraint omitted that state,
-- causing the rejection RPC to fail when it attempted to return a placement for correction.

alter table public.placements
  drop constraint if exists placements_status_check;

alter table public.placements
  add constraint placements_status_check
  check (status in ('pending', 'active', 'completed', 'cancelled', 'rejected'));

