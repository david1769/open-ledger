# OpenLedger ZA

OpenLedger ZA is a public-first funding transparency platform for South African
municipal procurement. Citizens can explore public records without an account;
institutional users sign in for protected workflows.

The platform models procurement obligations under **Section 217 of the
Constitution** (fair, equitable, transparent, competitive, and cost-effective
procurement), the **PFMA** (Public Finance Management Act) for national and
provincial entities, **MFMA Chapter 11** for municipalities, and the **PPPFA**
(Preferential Procurement Policy Framework Act). **POPIA** governs personal
information handling. Note: the Public Procurement Act 28 of 2024 was struck
down by the Constitutional Court on 17 Sep 2026 and is not applicable.

## Features

- **Public Citizen view** with anonymous budget totals, municipal allocations,
  project timelines, and blocked procurement alerts.
- Supplier tender submission with eligibility, PERSAL conflict-of-interest,
  Treasury benchmark, and shared bank-hash/IP checks.
- **Supply Chain Official gatekeeper** with role-based access, segregation of
  duties, and distinct multi-role sign-offs for contracts over R1,000,000.
- **AGSA Auditor** SHA-256 chained ledger verification and demo-only tamper
  simulation.
- **POPIA masking** of identity numbers and removal of supplier bank hashes
  and submission IPs from non-auditor responses.
- **Neon P1001 resilience** with bounded connection retries and HTTP 503
  mapping when the database remains unavailable.

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, and Tailwind CSS.
- **Backend:** Node.js, NestJS 11, and TypeScript.
- **Database and ORM:** PostgreSQL (Neon) and Prisma 6.
- **Authentication:** JWT sessions in HTTP-only, Secure, SameSite=Strict
  cookies; Passport-based authentication and role guards.
- **Testing:** Jest, Supertest, ts-jest, and NestJS testing utilities.
- **Hosting:** Vercel for the frontend and Render for the API.

## Screenshots

Screenshots are stored in [`docs/screenshots/`](docs/screenshots/).

![OpenLedger ZA public funding dashboard](docs/screenshots/openledger-dashboard.png)
![Public Citizen funding inspection](docs/screenshots/public-citizen-inspection.png)
![AGSA Auditor ledger view](docs/screenshots/agsa-auditor-ledger.png)

## Getting started

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `DIRECT_URL`,
   and `DEMO_MODE`. For Neon, `DATABASE_URL` is the pooled application URL and
   `DIRECT_URL` is the direct, unpooled URL preferred by the Nest runtime.
   Prisma's current datasource also reads `DATABASE_URL_UNPOOLED` for
   migrations and seeding; set it to the same direct endpoint as `DIRECT_URL`.
   Local PostgreSQL can use the same URL for all three database variables.
   Keep `DEMO_MODE=true` only for local demonstrations.
3. Generate the Prisma client with `npm run prisma:generate`.
4. Apply tracked local migrations with `npx prisma migrate dev`.
5. Seed local demonstration data with `npm run prisma:seed`.
6. Start the API with `npm run start:dev`. In another terminal, run the
   frontend commands in [React client](#react-client).
7. Run unit tests with `npm test` and API end-to-end tests with `npm run test:e2e`.

The Prisma schema is in `prisma/schema.prisma`. `PrismaService` connects when
the Nest application starts and disconnects during shutdown. It retries
startup P1001 errors and wraps read queries with bounded runtime retries for
transient Neon connection failures with exponential backoff, returning HTTP
503 with a safe message if the database remains unavailable. Interactive
transactions allow up to 10 seconds to acquire a connection and 30 seconds to
complete, so Neon cold starts do not expire the default 5-second transaction
while recording an audit event. If only a pooled URL is configured, the runtime
adds `pgbouncer=true` for Prisma 6 compatibility.

To verify connectivity after an idle period, request
`GET http://localhost:3000/api/v1/public/summary` without an authorization
header or cookie. It should return HTTP 200 after Neon wakes; if the database
remains unavailable, the API returns HTTP 503 and can be retried shortly.

The seed script uses upserts with fixed IDs, so it can be rerun without
deleting unrelated database records. Its company names are synthetic; the CIPC
values follow the registration-number format but are not verified registrations.
The SA ID values are intentionally invalid examples, not personal records.

## Demo API security

- The backend uses `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, and
  `GET /api/v1/auth/me`. Login issues a short-lived JWT in an HTTP-only,
  Secure, SameSite=Strict cookie. `JWT_SECRET` must be a high-entropy value of
  at least 32 characters in production. Serve the production UI and API over
  HTTPS and set `CLIENT_ORIGIN` to the exact trusted frontend origin.
- Public summary, budget, alerts, and project timeline GET routes are anonymous
  and the browser omits credentials when requesting them. The `/` page opens
  as the Public Citizen view. `/official` and `/auditor` require an authorized
  session; the header offers an Institutional Sign-In modal. There is no
  self-service account registration: institutional and supplier accounts must
  be provisioned.
- Seeded accounts cover CITIZEN, SUPPLIER, PROCUREMENT_OFFICER,
  BID_ADJUDICATION_COMMITTEE, CFO_APPROVER, and AGSA_AUDITOR. They have no
  password by default. To enable credential login for these demo accounts, set
  a non-production `DEMO_SEED_PASSWORD` of at least 12 characters before
  running `npm run prisma:seed`; the same password is hashed separately for
  each seeded user. Never use a demo password in production.
- The browser role switcher sends `X-Demo-Role` only when
  `VITE_DEMO_MODE=true`. The backend accepts it only when `DEMO_MODE=true` and
  `NODE_ENV` is not `production`, and maps each allowed role to its fixed
  seeded account. These headers are spoofable demo identity, not authentication.
  The role header is not attached to public GET requests. Leave both demo flags
  off in production.
- `@Roles(...)` checks the authenticated database role, and government roles
  are denied if their current PERSAL check is not clear. Municipal
  procurement/committee/CFO queries are scoped to the user's municipality;
  AGSA receives global read access. `/api/v1/audit/*` is AGSA-only.
- Public/official responses recursively mask `saIdNumber` values and remove
  `bankAccountHash` and `submissionIp`. Only AGSA responses bypass this
  masking. Login/session responses do not include raw ID numbers.
- CORS allows credentials only from `CLIENT_ORIGIN` (defaults to the React
  development origin `http://localhost:5173`).

The dangerous demo routes (`POST /api/v1/audit/demo/tamper/:id` and
`POST /api/v1/audit/demo/reset`) are disabled unless `DEMO_MODE=true` and
`NODE_ENV` is not `production`. Reset deletes tender contracts and audit
entries, then restores the seeded demo records in one transaction. The summary
calculates disbursed funds as allocated minus remaining, and savings from
blocked-award amounts in the audit ledger. The schema does not currently store
separate payment disbursements or a project status history.

## React client

The Vite + React + TypeScript frontend lives in `client/`. Copy
`client/.env.example` to `client/.env.local` to override the API URL if needed,
then run:

```sh
cd client
npm install
npm run dev
```

The dev server uses `http://localhost:5173`. For local role switching, copy
`client/.env.example` to `client/.env.local` and keep `VITE_DEMO_MODE=true`.
Set `DEMO_MODE=true` in the backend environment as well; those flags are
development-only and must be disabled in production.

## End-to-end demo workflow

- **Public Citizen:** filter budget allocations by municipality and ward,
  inspect a project's recorded award timeline, and review recent blocked tender
  award alerts. Public responses omit sensitive identity and banking fields.
- **Supplier:** select an allocation, enter contract and benchmark values, run
  CIPC-format, eligibility, PERSAL, price, collusion, and budget checks, then
  submit the tender for independent review.
- **Procurement Officer / Bid Adjudication Committee / CFO Approver:** review
  pending contracts in the municipal approval console. A creator cannot sign
  or clear their own tender. Contracts over R1,000,000 require distinct valid
  sign-offs from all three roles; the CFO then clears the award and the
  allocation is deducted in the same transaction. Lower-value contracts
  require CFO sign-off. Cash payment settlement is not modeled.
- **AGSA Auditor:** inspect and verify the SHA-256 audit chain, and use the
  demo-only tamper action to demonstrate integrity alerts. AGSA also has
  read-only cross-municipality contract access.

The checks are illustrative safeguards, not live integrations: CIPC is a
registration-number format check (not a registry lookup), PERSAL compares
against the seeded demo records, and the Treasury benchmark is entered by the
operator. Do not use the demo results as a production procurement decision.

The approval `signatureHash` is a server-generated HMAC integrity proof, not a
qualified electronic signature or personal private-key signature. Configure
`APPROVAL_SIGNATURE_SECRET` (at least 32 high-entropy characters) in production.
Before operational use, add institutional identity proofing, MFA/WebAuthn
enrollment, account recovery and lockout/rate limiting, key rotation and
external audit anchoring, and a reviewed legal/POPIA retention and access
policy. The multi-role sign-off threshold (R1,000,000) is illustrative; a
production deployment must align thresholds and approval chains with the
applicable **PFMA** or **MFMA (Ch. 11)** delegation framework, satisfy
**Section 217 of the Constitution** procurement principles, and comply with
**PPPFA** preferential procurement targets.

## Render deployment

The root `render.yaml` configures the backend service. See
[DEPLOYMENT.md](./DEPLOYMENT.md) for the Render Blueprint steps, required
Neon URL variables, production secrets, and frontend configuration.