-- Keep a lifetime send cap for each one-use QR token in addition to the rolling window.
alter table public.supervisor_qr_verifications
  add column if not exists otp_total_sends integer not null default 0;