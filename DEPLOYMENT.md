# Deployment

Use separate frontend and backend services. The repository's `render.yaml`
provides a Render Blueprint for the NestJS API; `client/vercel.json` configures
the Vite frontend build and client-side route fallback. Keep credentials in
the hosting providers' secret/environment settings, never in source control.

## Backend: Render

1. In Render, create a Blueprint from the repository and select the branch
   containing `render.yaml`.
2. Configure these environment variables in the backend service:
   - `DATABASE_URL`: Neon pooled connection URL for standard application
     connections.
   - `DIRECT_URL`: Neon direct, unpooled URL. The Nest runtime prefers this
     value when present.
   - `DATABASE_URL_UNPOOLED`: the same direct endpoint, required by the
     current Prisma datasource for migrations and seeding.
   - `DEMO_MODE=false` and `NODE_ENV=production`.
   - `CLIENT_ORIGIN`: the exact HTTPS origin of the frontend, without a
     trailing slash.
   - `JWT_SECRET` and `APPROVAL_SIGNATURE_SECRET`: generate distinct,
     high-entropy values of at least 32 characters in the provider's secret
     manager.
3. Deploy the service. The configured build generates Prisma Client and builds
   Nest; startup applies tracked migrations with `prisma migrate deploy`.
   `GET /` is the Render health check.

Do not enable demo-role headers, demo tamper/reset endpoints, or use
`DEMO_SEED_PASSWORD` in production. Do not run the demo seed script against a
production database. A production deployment must align approval thresholds and
sign-off chains with the applicable **PFMA** or **MFMA (Ch. 11)** delegation
framework, satisfy **Section 217 of the Constitution** procurement principles,
and comply with **PPPFA** preferential procurement targets. **POPIA** governs
retention of and access to personal information. Note: the Public Procurement
Act 28 of 2024 was struck down by the Constitutional Court on 17 Sep 2026 and
is not applicable.

## Frontend: Vercel

1. Create a Vercel project using `client/` as the root directory.
2. Use `npm install` and `npm run build` for installation and build; Vite
   writes the deployable site to `client/dist`.
3. Set `VITE_API_BASE_URL=/api/v1` and `VITE_DEMO_MODE=false` in the
   production environment.
4. Configure the `/api/v1/*` rewrite in `client/vercel.json` to proxy requests
   to the deployed backend. Keep the frontend and API on a compatible origin
   for the HTTP-only `SameSite=Strict` session cookie, or set backend
   `CLIENT_ORIGIN` to the exact frontend origin when using cross-origin calls.

## Database migrations and seed data

Neon provides pooled and direct connection URLs. Configure `DATABASE_URL` to
the pooled endpoint for application connections. Configure `DIRECT_URL` to the
direct endpoint for Nest runtime access; the runtime falls back to
`DATABASE_URL_UNPOOLED` and then `DATABASE_URL`. The Prisma datasource in
`prisma/schema.prisma` names `DATABASE_URL_UNPOOLED` as its direct URL, so
configure that variable to the same direct endpoint for Prisma CLI operations.

For local development, use `npx prisma migrate dev` to apply/create migrations
and `npm run prisma:seed` to load demo records. For deployment, use
`npx prisma migrate deploy` to apply committed migrations only; this command
does not create migrations or seed data. Keep seeding as an explicit,
controlled non-production operation.

## Cold starts and health verification

Neon compute may suspend while idle. On startup, the API retries Prisma
`P1001` connection failures with increasing delays. Transient query connection
failures also receive bounded retries; if they are exhausted, the API returns
HTTP 503 with a retry-safe message rather than an unhandled database error.

After deployment or an idle period, request `GET /api/v1/public/summary` on
the backend origin. A healthy/woken database returns HTTP 200 with the public
summary JSON. If the connection is still warming, retry after a short delay;
a persistent HTTP 503 indicates the API could not reconnect and its backend
logs and configured database URLs should be checked (without exposing those
URLs).
