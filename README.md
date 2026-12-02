# OpenLedger ZA

OpenLedger ZA is a NestJS backend for public funding transparency, using Prisma
and PostgreSQL.

## Getting started

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` for your PostgreSQL
   database.
3. Generate the Prisma client with `npm run prisma:generate`.
4. Create or update the database schema with `npx prisma db push`.
5. Seed the demo data with `npm run prisma:seed`.
6. Start the development server with `npm run start:dev`.

The Prisma schema is in `prisma/schema.prisma`. `PrismaService` connects when
the Nest application starts and disconnects during shutdown.

The seed script uses upserts with fixed IDs, so it can be rerun without
deleting unrelated database records. Its company names are synthetic; the CIPC
values follow the registration-number format but are not verified registrations.
The SA ID values are intentionally invalid examples, not personal records.

## Demo API security

- `GET /api/v1/public/summary`, `/api/v1/public/budgets`, and
  `/api/v1/public/projects/:id/timeline` require `CITIZEN`.
- `GET /api/v1/procurement/suppliers` and
  `POST /api/v1/procurement/tenders/award` require
  `SUPPLY_CHAIN_OFFICIAL`. Awards run fraud checks and atomically deduct
  remaining funds, create a contract, and append an audit entry when approved.
- `GET /api/v1/audit/ledger` and `/api/v1/audit/ledger/verify`, plus the demo
  reset/tamper routes, require `AGSA_AUDITOR`.
- Citizen responses have SA ID numbers and bank-account hashes stripped by
  the response interceptor.
- CORS allows the React development origin `http://localhost:5173`.

For local demos, pass `x-user-roles: CITIZEN`, `SUPPLY_CHAIN_OFFICIAL`, or
`AGSA_AUDITOR`, or pass mock claims such as
`x-mock-jwt-claims: {"roles":["AGSA_AUDITOR"]}`. These headers are accepted
only outside production and unless `DEMO_AUTH_ENABLED=false`. They are
spoofable and are not authentication: production deployments must verify JWTs
in authentication middleware and populate `request.user` with verified role
claims before enabling protected routes.

The dangerous demo routes (`POST /api/v1/audit/demo/tamper/:id` and
`POST /api/v1/audit/demo/reset`) are disabled unless `DEMO_MODE=true` and
`NODE_ENV` is not `production`. Reset deletes tender contracts and audit
entries, then restores the seeded demo records in one transaction. The summary
calculates disbursed funds as allocated minus remaining, and savings from
blocked-award amounts in the audit ledger. The schema does not currently store
separate payment disbursements or a project status history.
