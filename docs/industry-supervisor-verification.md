# Workplace supervisor verification and college follow-ups

## Placement contact verification

1. A student submits the workplace supervisor's full name, Kenyan mobile number and optional email from the Attachment Compliance page.
2. The HOD or Attachment Office independently contacts the company, records a verification note and marks the placement verified.
3. The verified contact on `student_placement_confirmations` becomes the only contact allowed to authorise QR logbook decisions.
4. Students cannot edit the contact after institutional verification. A new placement/contact confirmation must be recorded if the supervisor changes.

## QR supervisor review without paid SMS

- A QR is generated only for a submitted logbook entry linked to a placement whose supervisor contact has been institutionally verified.
- The QR token is random, stored as a SHA-256 hash, expires after 72 hours and is consumed after one decision.
- The supervisor enters the workplace mobile number recorded by the student and independently verified by the college.
- The server normalizes Kenyan phone formats and compares the entered number with the latest institution-verified supervisor contact before accepting the decision.
- The decision is written using the college-verified supervisor name and phone, never an arbitrary name supplied on the public page.
- No SMS provider, OTP, paid messaging account or SMS environment variables are required.
- Phone matching is not proof of phone ownership. The college must independently verify the contact with the employer and retain its verification note. QR links should be treated as sensitive and shared only with the intended supervisor.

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

The SMS OTP integration has been removed. QR review uses the college-verified supervisor phone match, one-use QR token, 72-hour expiry and an atomic database decision. The college should verify the supervisor's identity independently before enabling QR approval. Do not test by approving a real student's logbook entry; use a dedicated test placement and logbook entry.
