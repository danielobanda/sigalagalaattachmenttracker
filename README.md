# Sigalagala National Polytechnic — Industrial Attachment Tracker

A mobile-responsive industrial attachment management portal for **Sigalagala National Polytechnic**. The application uses Next.js, TypeScript, Supabase Auth and PostgreSQL, with role-based access for students, HODs, supervisors, industrial supervisors and System Admins.

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000. Run checks with `npx tsc --noEmit` and `npm run build`.

## Account onboarding

The portal uses institution-controlled onboarding:

- The **Sigalagala ICT Manager / ICT office** is the sole authorized authority for initiating and controlling the one-time first System Admin setup at `/setup-admin`.
- The ICT office creates a private setup link; the Admin setup page does not ask the user to type a token.
- The ICT office verifies the designated first administrator and removes the server-side setup token from Vercel immediately after successful handover.
- The first System Admin provisions HOD and supervisor accounts through **User Management**.
- Students are pre-registered with their official admission number and institutional email, then complete student signup.
- There is no public System Admin or staff registration.

See [docs/ADMIN_ONBOARDING.md](docs/ADMIN_ONBOARDING.md) for the secure link procedure, operational handover sequence and required environment variables.

## Backend and security

Supabase provides authentication, PostgreSQL data storage, row-level security and the private attachment-document storage bucket. The Supabase service-role key is used only by server-side routes and must never be exposed with a `NEXT_PUBLIC_` prefix. Apply the repository migrations to the configured Supabase project before production use.

## Deployment

Deploy the `main` branch to Vercel. Configure the Supabase environment variables and the one-time `INITIAL_ADMIN_SETUP_TOKEN` as described in the onboarding guide. Remove the bootstrap token from Vercel immediately after the first System Admin is created.

## Ownership

© 2026 Obanda Global Tech Solutions. All rights reserved.
