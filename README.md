# Sigalagala Attachment Tracker

A responsive Next.js demonstration prototype for monitoring industrial attachment at Sigalagala National Polytechnic.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Production build: `npm run build`.

## Features
- HOD dashboard with search, course/location filters, attendance indicators and course summary.
- Student portal with simulated GPS check-in, mock photo selection and interactive digital logbook.
- Supervisor approval and rejection workflow.
- Printable student attachment report.
- Responsive navigation and Sigalagala blue/orange visual identity.

## Demo accounts
No authentication is configured. Use the landing-page links to open the HOD dashboard or student portal. Supervisor and report pages are available from the sidebar.

## Demo data notice
All student names, placements, attendance, coordinates and progress are sample presentation data. Check-in coordinates and photo uploads are simulated; no backend or persistent database is connected. Browser state resets when the page is refreshed.

## Deploy to Vercel
Import this GitHub repository at https://vercel.com/new. Select Next.js and deploy from the `main` branch. No environment variables are required.