-- Add a dedicated role for the college Industrial Liaison Office.
-- Kept in its own migration so PostgreSQL can commit the enum value before
-- later migrations reference it.
alter type public.portal_role add value if not exists 'ilo';
