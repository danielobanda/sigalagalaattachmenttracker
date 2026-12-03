# Sigalagala National Polytechnic — Attachment Management System

A role-based, mobile-responsive industrial attachment tracking prototype using Next.js, TypeScript, Tailwind CSS and browser localStorage.

## Run locally
```bash
npm install
npm run dev
```
Open http://localhost:3000. Production build: `npm run build`.

## Presentation accounts
| Role | Username | Password |
|---|---|---|
| Student | DIT/1234/24 | 123456 |
| Lecturer / HOD | EMP/HOD/001 | 123456 |
| Supervisor | SUP/OBANDA/01 | 123456 |
| Admin | ADMIN/001 | 123456 |

## Features
- Role-based login and browser-persisted session.
- HOD dashboard, attendance summaries, filters and placement register.
- Student profile, device geolocation check-in, daily logbook and history.
- Supervisor review and approval/rejection with comments.
- Skills progress based on approved logbook entries.
- Printable report with Save as PDF through the browser print dialog.
- Messages, notifications and change-password workflow.

## Important limitations
This is a presentation prototype. Data is stored in the browser's localStorage and is not synchronized between users, devices or browsers. Shared demo credentials and client-side role checks are not secure authentication. Do not use real student personal data or treat GPS check-ins as tamper-proof evidence. Production deployment requires a server-side database, secure authentication, authorization, audit logs, backups and validated location policies.

The crest in this build is a temporary visual placeholder, not an official logo file. Replace it with an approved institutional asset before publication. The official portal URL could not be directly inspected for pixel-level details during this rebuild; the UI follows the requested ABN-style structure and the green/orange institutional crest identity.

## Deploy to Vercel
Import this GitHub repository at https://vercel.com/new. Choose Next.js and deploy from `main`. No environment variables are required.
