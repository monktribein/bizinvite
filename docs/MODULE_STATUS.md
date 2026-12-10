# Aamantra™ — Module Status Report (18 Core + Features A–H)

> **Classification Key:**
> - **Present (unverified at runtime):** Code exists and passes TypeScript typecheck; runtime tests (`vitest`) not yet executed in this environment.
> - **Partially Implemented:** Core models/routes exist, but required Aamantra capabilities are missing.
> - **Missing:** Not yet implemented.

---

## 1. Original 18 Core Modules

| # | Module | Status | Evidence | Missing / Gaps |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Authentication & Organization | **Present (unverified at runtime)** | `backend/src/modules/auth/`, `organizations/`, `users/` | Reconcile missing Ops & Partner roles; add guest-token auth |
| 2 | Event Management | **Present (unverified at runtime)** | `backend/src/modules/events/model.ts` | Category-driven UI presets for Wedding / Corporate / Spiritual |
| 3 | Functions & Sessions | **Present (unverified at runtime)** | `backend/src/modules/sessions/model.ts` (`EventSession`) | Add function `status`, `timezone`, `googleMapsUrl`, reschedule/cancel reminder sync |
| 4 | Guest & Participant Management | **Present (unverified at runtime)** | `backend/src/modules/guests/`, `guest-groups/`, `imports/` | Verify 1,000+ synthetic guest import & row-level error report |
| 5 | Digital Invitation Management | **Partially Implemented** | `backend/src/modules/campaigns/model.ts`, `templates/` | Per-guest personalized card rendering (image/PDF, English & Hindi) |
| 6 | WhatsApp Communication Engine | **Present (unverified at runtime)** | `backend/src/modules/conversations/whatsapp.client.ts`, `webhooks/` | Verify worker restart idempotency with live test run |
| 7 | RSVP & Attendance Confirmation | **Partially Implemented** | `backend/src/modules/rsvps/model.ts` | Store RSVP **per guest per function** + adult/child counts + cutoff |
| 8 | Automated Reminder Engine | **Partially Implemented** | `backend/src/modules/reminder-rules/model.ts` | Morning-of-function daily attendance check ("Are you attending today?") |
| 9 | Guest Self-Service Event Page | **Missing** | — | Mobile-friendly `/guest/[token]` page (no login, schedule, RSVP, logistics) |
| 10 | Guest Support & Communication | **Partially Implemented** | `backend/src/modules/conversations/`, `events/model.ts` (`faqs`) | Automated WhatsApp Guest Assistant + support escalation tickets |
| 11 | Accommodation Management | **Partially Implemented** | `backend/src/modules/rsvps/model.ts` (`GuestRequirement`) | `requested → assigned → confirmed` workflow, rooming list, guest notification |
| 12 | Transportation Management | **Partially Implemented** | `backend/src/modules/rsvps/model.ts` (`GuestRequirement`) | Pickup point/time, vehicle/driver assignment, transport list |
| 13 | Digital Guest Pass & QR Check-in | **Present (unverified at runtime)** | `backend/src/modules/passes/`, `check-ins/` | Verify end-to-end with P1 approval |
| 14 | Event Organizer Dashboard | **Present (unverified at runtime)** | `frontend/src/app/dashboard/*`, `backend/src/modules/reports/` | Add function-wise expected vs. confirmed-today attendance views |
| 15 | Central Operations Dashboard | **Missing** | — | Internal operations panel across customer organizations |
| 16 | Distribution Partner Management | **Missing** | — | Partner registration, referrals, attribution, Partner Panel |
| 17 | Post-Event Communication | **Missing** | — | Thank-you messages, feedback collection, event closure/archive |
| 18 | Super Admin Panel | **Partially Implemented** | `backend/src/modules/organizations/routes.ts` | Dedicated Super Admin UI panel in `frontend/src/app/` |

---

## 2. New Business Requirements (Features A–H)

| Feature | Status | Notes |
| :--- | :--- | :--- |
| **A. Personalized Invitation Cards** | **Missing** | Artwork upload, English/Hindi Devanagari rendering, preview, background jobs, fallback |
| **B. AI Personalized Invitation Videos** | **Missing** | Host base video, script, feasibility/cost report first, pilot, card fallback |
| **C. Function-Wise Invitations & Per-Function RSVP** | **Partially Implemented** | `EventSession` + `invitedSessionIds` exist; need per-function RSVP records |
| **D. Morning-of-Function Attendance Check** | **Missing** | Event-timezone morning WhatsApp prompt + reply update + organizer view |
| **E. Accommodation & Transport in RSVP** | **Partially Implemented** | `GuestRequirement` exists; needs structured fields + assignment workflow |
| **F. Pending-RSVP Automated Voice Call** | **Missing** | India DND/TRAI + provider assessment first; call queue + human escalation |
| **G. WhatsApp Guest Assistant** | **Missing** | Answers strictly from approved event data; escalates unknown to support ticket |
| **H. Consent-Based Photo Matching & Delivery** | **Missing** | Privacy/legal review first; manual review queue; expiring private links; manual fallback |
