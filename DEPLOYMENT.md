# Deploy the backend to Render

The root `render.yaml` defines a Render web service for the NestJS API. It
builds the Prisma client and backend, applies tracked Prisma migrations on
startup, and uses `GET /` as its health check. Node.js is pinned to 22.22.0
for consistent Prisma support.

## Deploy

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
     trailing slash (for example, `https://your-frontend.onrender.com`).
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

The API deployment does not host the React frontend. Deploy `client/` as a
separate static site and set its `VITE_API_BASE_URL` build variable to
`https://<your-api-service>.onrender.com/api/v1`, and set
`VITE_DEMO_MODE=false`. The API’s `CLIENT_ORIGIN` must match the frontend’s
deployed origin exactly so credentialed requests pass CORS and the frontend
does not send demo-role headers in production.