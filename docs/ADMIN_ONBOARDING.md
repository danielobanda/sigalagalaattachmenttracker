# Sigalagala portal account onboarding

This deployment is configured for **Sigalagala National Polytechnic only**. It is not a public multi-college registration service.

## Institutional onboarding sequence

1. **Institutional authorization:** Sigalagala designates the ICT office and the officer who will own the portal's initial System Admin account. The setup token is delivered to that authorised officer through a secure channel.
2. **One-time first administrator:** Configure the Supabase and Vercel server environment variables, then open `/setup-admin`. The authorised officer enters the one-time token and creates the first System Admin with an official institutional email and a strong password. The database allows this bootstrap only while no profiles exist and protects concurrent attempts.
3. **Secure handover:** The designated officer signs in, confirms access and changes/keeps a unique strong password. Remove `INITIAL_ADMIN_SETUP_TOKEN` from Vercel immediately after successful setup, then redeploy if required. Do not retain shared developer credentials or leave the bootstrap token configured.
4. **Staff provisioning:** The System Admin uses **User Management** to create HOD, departmental supervisor and industrial supervisor accounts from institution-verified staff details. System Admin accounts cannot be created through the normal staff form. Share each generated temporary password privately and instruct the recipient to change it after signing in.
5. **Student onboarding:** The System Admin pre-registers students with the official admission number, name, course and institutional email. Students then use the student signup flow with the same admission number and email to activate their own account. Unmatched student details must not create an account.
6. **Ongoing access control:** Use User Management to review accounts and deactivate access when a staff member or student should no longer use the portal. Account actions are written to audit logs.

## Required server environment

Set these in Vercel (never expose the service-role key in browser code):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `INITIAL_ADMIN_SETUP_TOKEN` — a high-entropy, one-time secret; remove after initial setup.

The live database must have the matching migrations applied. Never paste environment secrets into source control, screenshots, issue comments or chat.

## Security boundaries

- No public Admin or staff self-registration.
- Only trusted server-side role metadata can provision staff roles.
- Public student signup is limited to a matching pre-registered student record.
- The service-role key stays server-side.
- The initial Admin bootstrap is one-time and token-gated; the database enforces the first-profile rule atomically.
- Keep the current deployment scoped to Sigalagala. A future multi-institution product would require a separately designed tenant-isolation and authorization review; do not assume this single-institution setup is tenant-safe.

## Operational note

This workflow follows an institution-controlled model suitable for an ICT-managed campus system. It is our recommended onboarding design; it should not be represented as a verified description of ABNO's private administrator-provisioning implementation.
