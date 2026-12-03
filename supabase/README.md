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
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

The publishable key is intended for browser use. Never put a Supabase secret/service-role key in a `NEXT_PUBLIC_*` variable or commit it to GitHub.

## Authentication configuration still required

The current portal's username-only sign-in and password-reset experience must be connected to a verified account-provisioning flow before real users are invited. Do not turn off email confirmation or enable open staff/admin registration as a shortcut. Staff and administrator roles must be provisioned by an authorized administrator; public signup is restricted to the student role by the database auth trigger.

## Security

Row Level Security is enabled on all application tables. Student access is limited to their own records; HOD access is department-scoped; supervisors are scoped to assigned placements; administrators have system-wide access. Storage objects are private and scoped to the uploader's authenticated folder and authorized student record.

No sample student records or demo passwords have been inserted into this project. The existing localStorage prototype remains in the application until its UI workflows have been migrated and tested against Supabase.
