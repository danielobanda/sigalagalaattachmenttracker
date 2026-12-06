# Workplace supervisor verification and college follow-ups

## Placement contact verification

1. A student submits the workplace supervisor's full name, Kenyan mobile number and optional email from the Attachment Compliance page.
2. The HOD or Attachment Office independently contacts the company, records a verification note and marks the placement verified.
3. The verified contact on `student_placement_confirmations` becomes the only contact allowed to authorise QR logbook decisions.
4. Students cannot edit the contact after institutional verification. A new placement/contact confirmation must be recorded if the supervisor changes.

## QR and SMS OTP flow

- A QR is generated only for a submitted logbook entry linked to a placement whose supervisor contact has been institutionally verified.
- The QR token is random, stored as a SHA-256 hash, expires after 72 hours and is consumed after one decision.
- The supervisor enters the registered mobile number. The API compares it with the institution-verified contact and sends a six-digit OTP.
- OTP lifetime: 5 minutes. Maximum 5 verification attempts per OTP. Resend cooldown: 60 seconds. Maximum 3 sends per 15-minute window and 5 sends over the lifetime of one QR token.
- OTP hashes are HMAC-SHA256 using `OTP_HASH_SECRET` (or the server-only Supabase service-role key as fallback).
- Only the registered supervisor name and phone from the verified placement are written to the final QR decision. The public page cannot submit an arbitrary supervisor identity.

## Africa's Talking configuration

Set these as **server-side Vercel Environment Variables** for Preview and Production. Never use a `NEXT_PUBLIC_` prefix for SMS credentials.

### Sandbox testing

- `AT_ENV=sandbox`
- `AT_USERNAME=sandbox`
- `AT_API_KEY=<sandbox API key>`
- `OTP_HASH_SECRET=<long random secret>`

Use the Africa's Talking simulator for sandbox delivery. Sandbox messages do not reach a normal mobile handset.

### Production

- `AT_ENV=production` (or omit it)
- `AT_USERNAME=<your live Africa's Talking app username>`
- `AT_API_KEY=<your live API key>`
- `AT_SENDER_ID=<approved sender ID>` (optional until approved)
- `OTP_HASH_SECRET=<long random secret>`

Create a live Africa's Talking application, generate its API key and arrange a sender ID if the institution wants branded messages. Top up the SMS account before real OTP delivery. Redeploy after setting environment variables.

## Industry Supervisor Follow-up

When the HOD or Attachment Office verifies a placement, the database schedules follow-up calls for approximately day 14, day 35 and day 56 after the placement start date, omitting dates beyond the placement end date.

The HOD and System Administrator can record:
- Whether the supervisor was reached
- Attendance and punctuality feedback
- Task performance and practical skills progress
- Conduct and overall rating
- Supervisor comments and next action

An unanswered call is recorded as **Unreachable**, not as a failed student assessment. Staff can set a retry date; the system creates a separate scheduled follow-up so the unsuccessful attempt remains in the audit history.

## Operational note

The database migration is applied to the Sigalagala Supabase project. The SMS flow remains unavailable until the Africa's Talking credentials are added to Vercel. Do not test by approving a real student's logbook entry; use a dedicated test placement and logbook entry.
