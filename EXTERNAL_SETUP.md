# External Vercel deployment (no Manus services required)

## Working without an account
Set the server-only Vercel environment variable `GEMINI_API_KEY` to your Google Gemini API key for Production. `GEMINI_MODEL` is optional (defaults to gemini-flash-latest when a Gemini key is configured); `GEMINI_TIMEOUT_MS` defaults to 25000. The direct Gemini adapter uses the official Google endpoint, structured JSON, and the existing outfit scoring and validation. The logo and original replacement sample photographs are served locally.

## Account, private images and history
Create a Supabase project. In SQL Editor, run `supabase/migrations/001_fitcheck.sql` once. This creates private tables and a private storage bucket; RLS is enabled, browser roles have no direct table access, and the existing tRPC server checks record and image ownership. Do not add any public storage policy.

In Vercel Project Settings → Environment Variables add:
- `SUPABASE_URL`: project HTTPS URL.
- `SUPABASE_ANON_KEY`: project publishable (or legacy anon) key.
- `SUPABASE_SERVICE_ROLE_KEY`: project secret (or legacy service_role) key, **Secret, server-only**.
- `JWT_SECRET`: unique cryptographically random secret, at least 32 characters. Generate locally, never commit it.

In Supabase Authentication settings enable email/password accounts and set Site URL to `https://heyy-theta.vercel.app`. Keep email confirmation enabled. Configure a production SMTP provider when needed. The sign-in screen uses verified email/password accounts, not Manus OAuth, and issues a one-day HTTP-only session. The user must sign in again afterward. If Manus OAuth variables are still set in Vercel, remove `VITE_APP_ID` and `VITE_OAUTH_PORTAL_URL` for the independent login flow. Old Manus accounts and history are not automatically migrated.

## Deployment
Vercel should build the repository root using its Vite preset, Node.js 22+, pnpm (version pinned by packageManager), and output directory `dist/public`. The `api/index.js` self-contained CommonJS bundle is deployed by Vercel as a Node.js function. Regenerate it using `pnpm build:api` after server changes, and commit it with the source. Redeploy after changing credentials. Do not set any secret with a `VITE_` prefix. Verify guest analysis, registration and email confirmation, login, history, and private photo access with real credentials. Vercel's firewall/rate limiting and Gemini project quota limits should be configured before broad public launch. Supabase service keys give privileged access; keep them in Vercel only.

## Credentials
A successful local typecheck/build and mocked adapter tests do not prove that a real provider accepts the configured key, model or quota. No secrets are in this repository. To use the legacy Manus MySQL/Forge path instead, see DEPLOYMENT_EXTERNAL.md.
