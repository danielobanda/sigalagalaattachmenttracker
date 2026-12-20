-- Add a dedicated portal role for Departmental Industrial Liaison Officers.
alter type public.portal_role add value if not exists 'dilo';
