# Aamantra™ (formerly BizInvite) — System Architecture & Database Analysis

> **Audit Basis:** Verified by read-only inspection of `/Users/adityayadav/Desktop/bizinvite` (`backend/` and `frontend/`).

---

## 1. Actual Technology Stack

| Layer | Technology | Version / Details | Source |
| :--- | :--- | :--- | :--- |
| **Frontend** | Next.js + React + TypeScript | Next.js `16.3.6`, React `19.2.8`, Tailwind CSS `^4`, TanStack Query `^5.103.2` | `frontend/package.json` |
| **Backend** | Express + TypeScript + Zod | Express `5.2.1`, TypeScript `5.9.3`, Zod `3.25.76` | `backend/package.json` |
| **Database** | MongoDB + Mongoose | Mongoose `8.24.4` (`bizinvite_db`) | `backend/src/config/env.ts` |
| **Authentication** | Custom JWT + bcryptjs | Access/refresh tokens with session family rotation & DB role lookup | `backend/src/modules/auth/`, `backend/src/middleware/auth.ts` |
| **Background Jobs** | MongoDB-backed `Scheduler` | `scheduledJobs` collection + atomic `claimNextJob` lock | `backend/src/scheduler/scheduler.ts` |
| **File Storage** | GridFS + AWS S3 | GridFS (`campaignMedia`) for campaign media; `@aws-sdk/client-s3` for exports | `backend/src/modules/campaigns/model.ts`, `backend/package.json` |
| **Messaging** | Meta WhatsApp Cloud API | `v21.0` with dry-run mode, template sync, signed webhooks | `backend/src/modules/conversations/whatsapp.client.ts` |
| **Testing** | Vitest + Supertest | Vitest `3.2.7` + `mongodb-memory-server` (20 test files) | `backend/tests/` |

> **Stack Decision:** Keep Express + MongoDB + Next.js. Use S3 (`@aws-sdk/client-s3`) for upcoming heavy media (personalized invitation cards, host videos, event photos).

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    U[Organizer / Staff] -->|HTTPS| FE[Next.js 16 Frontend]
    FE -->|REST /api/v1 + JWT| API[Express 5 API]
    META[Meta WhatsApp Cloud API] -->|Signed Webhooks| API
    API -->|Outbound Templates & Replies| META
    API -->|Mongoose + tenantGuardPlugin| DB[(MongoDB)]
    API -->|Enqueue| DB
    SCH[In-Process / Worker Scheduler] -->|Atomic claimNextJob| DB
    SCH -->|Send Messages / Export| META
    API & SCH -->|Heavy Files| S3[(AWS S3 / GridFS)]
```

---

## 3. Current Database ER Diagram

```mermaid
erDiagram
    Organization ||--o{ Event : owns
    Organization ||--o{ Guest : owns
    Organization ||--o{ Venue : owns
    Event ||--o{ EventSession : has
    Event ||--o{ EventGuest : invites
    Guest ||--o{ EventGuest : "invited to"
    EventGuest ||--o| Rsvp : "overall RSVP"
    EventGuest ||--o| GuestRequirement : "logistics needs"
    EventGuest ||--o{ Pass : "issued QR pass"
    EventGuest ||--o{ CheckIn : "gate scans"
    Event ||--o{ Campaign : runs
    Campaign ||--o{ CampaignRecipient : targets
    Event ||--o{ ReminderRule : configures
    Guest ||--o{ Consent : "opt-in/out log"
```

---

## 4. Role-Permission Matrix (Current 7 Roles)

Defined in `backend/src/common/constants/roles.ts`:

| Role | Scope | Key Capabilities |
| :--- | :--- | :--- |
| `PLATFORM_SUPER_ADMIN` | Platform-wide | Full permissions + cross-tenant `X-Organization-Id` + org creation |
| `ORGANIZATION_OWNER` | Organization | Full org permissions including `team:manage` and `settings:manage` |
| `EVENT_ADMINISTRATOR` | Organization | Events, guests, campaigns, RSVP, reminders, passes, check-in, reports |
| `GUEST_MANAGER` | Organization | Guests, imports, RSVP, passes, check-in, reports |
| `COMMUNICATION_MANAGER` | Organization | Campaigns, reminders, view guests/events/RSVP/reports |
| `CHECK_IN_EXECUTIVE` | Organization | View events/guests, perform check-in |
| `READ_ONLY_VIEWER` | Organization | Read-only across events, guests, campaigns, RSVP, reminders, reports |

> **Note:** `Operations Manager`, `Operations Executive`, `Distribution Partner`, and `Guest (token-scoped)` are not yet implemented.

---

## 5. Security & Reliability Findings

1. **Tenant Isolation (Strong):** `tenantGuardPlugin` (`backend/src/common/utils/model.ts`) throws `TenantGuardError` if any Mongoose query on a tenant-owned model omits `organizationId`. `resolveTenant` (`backend/src/middleware/tenant.ts`) rejects mismatched `X-Organization-Id` headers or body `organizationId`.
2. **Auth & RBAC (Strong):** `authenticate` (`backend/src/middleware/auth.ts`) reloads user status and org membership from MongoDB on every request.
3. **WhatsApp Webhooks (Strong):** `webhooks/controller.ts` verifies `x-hub-signature-256` against `rawBody` using `WHATSAPP_APP_SECRET`.
4. **Gap — Guest Self-Service Tokens:** No unguessable, expiring guest-event token exists yet for no-login guest RSVP pages (only QR `Pass` tokens exist).
5. **Gap — Test Execution in Sandbox:** `backend/npm run typecheck` passed, but `vitest` could not run inside the restricted sandbox because `mongodb-memory-server` attempted to `stat` outside the workspace.
6. **Gap — Deployment:** No `Dockerfile` or `docker-compose.yml` exists in the repository root.
