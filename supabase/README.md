# Sigalagala Supabase setup

A dedicated Supabase project has been provisioned for this application.

- Project: `sigalagala-attachment-tracker`
- Project ref: `mieldblztvqghbdmnviy`
- Region: `ap-south-1` (Mumbai)
- Database: PostgreSQL 17
- Schema: departments, profiles, students, organizations, placements, logbook_entries, assessments, attachment_documents, notifications, attendance_checkins and audit_logs.
- Storage: private `attachment-documents` bucket (10 MB per object; PDF/JPEG/PNG/WebP).

## Environment variables

Set these in Vercel for Preview and Production, then redeploy:

```env
NEXT_PUBLIC_SUPABASE_URL=https://mieldblztvqghbdmnviy.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY\nSUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SECRET_KEY
```

The publishable key is intended for browser use. The server-side username-to-account lookup and password-reset endpoints require `SUPABASE_SERVICE_ROLE_KEY`, configured only as a server-side Vercel environment variable. Never put this secret in a `NEXT_PUBLIC_*` variable or commit it to GitHub. Retrieve it from Supabase Dashboard → Project Settings → API Keys → Secret key.

## Authentication configuration still required

Signup now creates a Supabase Auth account using the student's real email address and stores their admission/staff username in the profile. Email confirmation should remain enabled. The login API securely resolves that username to the account's verified email using the server-only service key, then authenticates with the submitted password. Password reset sends a recovery email without revealing whether a username exists. Staff and administrator roles must be provisioned by an authorized administrator; public signup is restricted to the student role by the database auth trigger.

## Security

Row Level Security is enabled on all application tables. Student access is limited to their own records; HOD access is department-scoped; supervisors are scoped to assigned placements; administrators have system-wide access. Storage objects are private and scoped to the uploader's authenticated folder and authorized student record.

No sample student records or demo passwords have been inserted into this project. The existing localStorage prototype remains in the application until its UI workflows have been migrated and tested against Supabase.
