create or replace function public.enforce_three_month_attachment_period()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.start_date is null then
    raise exception 'An attachment start date is required for the fixed three-month period.';
  end if;
  new.end_date := (new.start_date + interval '3 months' - interval '1 day')::date;
  return new;
end;
$$;
