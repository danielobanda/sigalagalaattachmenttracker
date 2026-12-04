# Sigalagala portal account onboarding

This deployment is configured for **Sigalagala National Polytechnic only**. It is not a public multi-college registration service.

## Authorized first-Admin authority

The **Sigalagala ICT Manager / ICT office is the sole institutional authority for initiating and controlling the first System Admin onboarding**. The ICT Manager coordinates the setup, verifies the institution's designated first System Admin, and retains custody of the one-time setup secret. The ICT office issues a private setup link only to the person authorized to complete the account creation.

The `/setup-admin` page is a one-time technical bootstrap endpoint, not a public registration route. The browser form does not display or request the setup token. The ICT-issued link carries the token in its URL fragment; the page reads it in the browser, immediately removes the fragment from the address bar, and sends it only in the bootstrap request header. URL fragments are not sent as part of the HTTP request. The database independently permits bootstrap only while no profiles exist.

## Institutional onboarding sequence

1. **ICT authorization:** The Sigalagala ICT Manager / ICT office authorizes the initial setup and identifies the institutional officer who is to hold the first System Admin account.
2. **Prepare the secure link:** Configure the server environment variables in Vercel, including a high-entropy `INITIAL_ADMIN_SETUP_TOKEN`. Create the private setup link by appending `#` and the exact token value to the setup URL, for example `https://YOUR-PRODUCTION-DOMAIN/setup-admin#YOUR_TOKEN`. Do not put the token in a query parameter. Share the complete link only with the designated person through a secure channel; do not place it in public messages, tickets or screenshots.
3. **One-time first administrator:** The authorized person opens the private link. The token is read automatically and is not shown in a form field. The first System Admin account is created using the designated officer's name, official institutional email, username and password (minimum 6 characters). The database allows this bootstrap only while no profiles exist and protects concurrent attempts.
4. **Secure handover:** The ICT office confirms that the first System Admin can sign in, then hands over account control securely to the designated institutional account holder. Remove `INITIAL_ADMIN_SETUP_TOKEN` from Vercel immediately after successful setup, then redeploy if required. Removing the variable disables any further bootstrap attempt.
5. **Staff provisioning:** The first System Admin uses **User Management** to create HOD, departmental supervisor and industrial supervisor accounts from institution-verified staff details. System Admin accounts cannot be created through the normal staff form. Share each generated temporary password privately and instruct the recipient to change it after signing in.
6. **Student onboarding:** The System Admin pre-registers students with the official admission number, name, course and institutional email. Students then use the student signup flow with the same admission number and email to activate their own account. Unmatched student details must not create an account.
7. **Ongoing access control:** Use User Management to review accounts and deactivate access when a staff member or student should no longer use the portal. Account actions are written to audit logs.

## Required server environment

Set these in Vercel (never expose the service-role key in browser code):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `INITIAL_ADMIN_SETUP_TOKEN` — a high-entropy, one-time secret controlled by the Sigalagala ICT Manager / ICT office; remove after initial setup.

The live database must have the matching migrations applied. Never paste environment secrets into source control, screenshots, issue comments or chat.

## Security boundaries

- The Sigalagala ICT Manager / ICT office is the sole authorized institutional authority for first Admin onboarding and custody of the bootstrap token.
- No public Admin or staff self-registration.
- The `/setup-admin` page has no visible token field; it requires a private ICT-issued link and is database-limited to the first profile.
- The setup token is not embedded in page HTML or exposed as a public environment variable. The client reads it from the URL fragment, removes the fragment from the address bar, and sends it in a request header.
- Only trusted server-side role metadata can provision staff roles.
- Public student signup is limited to a matching pre-registered student record.
- The service-role key stays server-side.
- The initial Admin bootstrap is one-time and token-gated; the database enforces the first-profile rule atomically.
- Keep the current deployment scoped to Sigalagala. A future multi-institution product would require a separately designed tenant-isolation and authorization review; do not assume this single-institution setup is tenant-safe.

## Operational note

This workflow follows an institution-controlled model suitable for an ICT-managed campus system. It is our recommended onboarding design; it should not be represented as a verified description of ABNO's private administrator-provisioning implementation.
