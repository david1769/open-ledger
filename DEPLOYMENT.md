# Deploy the backend to Render

The root `render.yaml` defines a Render web service for the NestJS API. It
builds the Prisma client and backend, applies tracked Prisma migrations on
startup, and uses `GET /` as its health check. Node.js is pinned to 22.22.0
for consistent Prisma support.

## Deploy the backend to Render

1. Push this repository and the deployment files to the Git branch you want
   Render to deploy.
2. In Render, choose **New → Blueprint**, connect the repository, and select
   the branch containing `render.yaml`.
3. When prompted, provide:
   - `DATABASE_URL`: the database URL for application connections (normally
     Neon’s pooled URL).
   - `DATABASE_URL_UNPOOLED`: the direct, unpooled URL. Prisma Migrate uses
     this for schema migrations. The current `PrismaService` also prefers this
     URL at runtime when it is set.
   - `CLIENT_ORIGIN`: the exact HTTPS origin of the deployed frontend, with no
     trailing slash.
4. Let Render generate `JWT_SECRET` and `APPROVAL_SIGNATURE_SECRET`, then
   deploy the Blueprint.
5. After deployment, open the service URL and confirm `/` reports that the API
   is running. Then request `/api/v1/public/summary` and confirm it returns
   HTTP 200.

The service sets `NODE_ENV=production` and `DEMO_MODE=false`; demo-role
headers and demo tamper/reset endpoints are therefore disabled. Do not set
`DEMO_SEED_PASSWORD` or run the demo seed script against a production
database. `prisma migrate deploy` applies only committed migrations and is
safe to run again when the service restarts.

## Deploy the frontend to Vercel

The `client/vercel.json` config sets the Vite build output and rewrites
client-side routes to `index.html`. The project `openledger-za-frontend` is
deployed at <https://openledger-za-frontend.vercel.app/>. Its Production
environment variables are `VITE_API_BASE_URL=/api/v1` and
`VITE_DEMO_MODE=false`.

Deploy future local changes from `client/` with `vercel deploy --prod`. The
project is currently deployed from the CLI, not connected to GitHub for
automatic deployments. To enable deploy-on-push, connect the Vercel project to
the repository in Vercel.

The Vercel rewrite proxies `/api/v1/*` requests to the Render API, keeping
browser API calls same-origin so the app's `SameSite=Strict` authentication
cookie works without a custom domain. If the Render service URL changes, update
the rewrite destination in `client/vercel.json` and redeploy Vercel. If you
make direct cross-origin API calls instead of using the rewrite, set Render’s
`CLIENT_ORIGIN` to the exact Vercel production origin.