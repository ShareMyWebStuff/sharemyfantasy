ShareMyFantasy uses Next.js App Router, TypeScript, shadcn/ui, Better Auth and PostgreSQL. Use Node.js 24.10 or later in the 24.x release line and npm; `.nvmrc` pins the development version. The lockfile pins compatible Better Auth and Prisma packages. Prisma 7 is deliberate: the current Better Auth Prisma adapter does not support Prisma 8. The `effect` override is the compatible security patch for Prisma's transitive dependency ([advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw)).

## Local development (Windows PowerShell)

Start Docker Desktop with its Linux engine, then run these commands from a clean clone:

```powershell
npm ci
Copy-Item .env.example .env
npm run auth:secret
```

Use **only the root `.env` file** for local settings. Next.js loads it automatically; `prisma7.config.ts` loads it for Prisma; the database commands explicitly pass it to Docker Compose. Do not add a competing `.env.local` or `.env.development` file. Existing shell variables take precedence, as do Railway variables in production. `.env` and other local environment files are ignored by Git; `.env.example` contains no real secrets. The secret command fills the empty value without printing it and refuses to overwrite an existing secret.

Fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, and `RESEND_FROM` in `.env` using the provider setup below. Keep `BETTER_AUTH_URL=http://localhost:3000` locally. The example database URL and Compose defaults already agree: database, user and local-only password are all `sharemyfantasy`.

```powershell
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), choose **Sign in**, then test email and Google sign-in. Only PostgreSQL runs in Docker; Next.js runs on your computer. On macOS/Linux, replace `Copy-Item .env.example .env` with `cp .env.example .env`; the npm commands are the same.

If port 5432 is in use, set `POSTGRES_PORT=5433` **and** change the port in `.env`'s `DATABASE_URL` to `5433` before starting the database. The port is bound to `127.0.0.1`, not exposed to your network. Local database defaults are for development; production uses Railway's generated credentials.

| Command | Purpose |
| --- | --- |
| `npm run db:up` | Start PostgreSQL 17 in the background and wait for its `pg_isready` health check. |
| `npm run db:down` | Stop/remove the local database container, preserving its named data volume. |
| `npm run db:migrate -- --name describe_change` | Create and apply a development migration after a schema change. Commit the resulting migration. |
| `npm run db:deploy` | Apply committed migrations, locally or during Railway pre-deploy. |
| `npm run db:generate` | Generate the Prisma client without connecting to a database. |

`db:down` followed by `db:up` reuses the same `sharemyfantasy_postgres_data` volume. Deleting that volume is a separate data reset. The build generates Prisma Client and does not apply migrations or connect to production PostgreSQL.

## Google and Resend settings

In Google Cloud, configure the OAuth consent screen and create an OAuth client of type **Web application**. Add these authorised JavaScript origins: `http://localhost:3000` and `https://www.sharemyfantasy.com`. Add these exact authorised redirect URIs:

```text
http://localhost:3000/api/auth/callback/google
https://www.sharemyfantasy.com/api/auth/callback/google
```

Copy the client ID and secret into the corresponding environment variables. While the Google app is in testing mode, add your test Google account to its audience. For launch, complete Google's publishing requirements. Sign-in requests identity scopes only; it does not request access to Google Drive, contacts or other account content.

In Resend, verify a sender domain, create an API key with sending access and set `RESEND_API_KEY`. Set `RESEND_FROM` to a sender on that domain, for example `ShareMyFantasy <signin@your-verified-domain.com>`. For a practical local delivery test, run the app with those real Resend settings, request a code to an email address you control, and read it in that inbox. Resend's restricted testing sender can only deliver to the permitted account recipient; use a verified domain for other recipients. No console transport prints codes or email bodies.

Use the newest delivered six-digit code within five minutes. A successful sign-in consumes it; three failed verification attempts require a new code. Sends and resends are limited to one per minute per IP; sign-in attempts are also limited to ten per minute per IP. Local requests share a bucket. The UI shows a 60-second resend cooldown and refreshing does not send another email. A resend replaces the previous code. Delivery failures, expired codes and exhausted attempts have recovery feedback without disclosing whether an account already exists.

## Railway production

These are deployment instructions; the repository setup does not provision services or change a live deployment.

1. In the same Railway project **and production environment** as the Next.js service, choose **New → Database → PostgreSQL**. On the Next.js service's **Variables** tab, use the variable reference picker to reference the PostgreSQL service's `DATABASE_URL`. For a service named `Postgres`, the result is:

   ```text
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   ```

   `Postgres` must match the database service's actual name. Keep this as a Railway reference so credentials remain managed there. Use the project's private database connection; no public database proxy is needed for the web service.

2. Set these variables on the Next.js service: `BETTER_AUTH_URL=https://www.sharemyfantasy.com`, a newly generated `BETTER_AUTH_SECRET` of at least 32 random bytes, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, and `RESEND_FROM`. Generate a different production secret in your secret manager or a separate local temporary environment file, then store its value in Railway. Do not copy production secrets into source control. Do not set local `POSTGRES_PORT` or use the development database password in production.

3. Confirm the production Google callback above is registered and the Resend sender is verified. Add the custom domain `www.sharemyfantasy.com` to the web service and complete Railway's DNS instructions so the auth base URL and served origin agree.

4. Configure **Build Command** as `npm run build`, **Pre-deploy Command** as `npm run db:deploy`, and **Start Command** as `npm start`. Use Node 24.x and install the lockfile dependencies, including the pinned Prisma CLI needed by pre-deploy. Railway supplies `PORT`; Next.js uses it automatically. Migration failure must block the deployment. Keep `prisma migrate dev` and `db push` out of production startup.

5. Deploy, visit `https://www.sharemyfantasy.com/sign-in`, and verify both methods, username onboarding, returning-member access and sign-out. Check that the browser and page show only the public username, never the Google name, login email or Google avatar. Signing in grants account access; **it does not verify age**. Serve traffic through Railway's edge: when Railway supplies `RAILWAY_ENVIRONMENT_ID`, the app trusts its `X-Real-IP` header for rate limiting; do not expose a direct origin that bypasses that proxy.

Railway's [PostgreSQL guide](https://docs.railway.com/databases/postgresql) describes service references, and its [pre-deploy guide](https://docs.railway.com/deployments/pre-deploy-command) explains migration execution before the application starts.

## Verification

```powershell
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
```

The integration checks load the same root `.env`, require a local database URL, and use committed migrations; keep them separate from production. For a manual persistence check, create a local test member, run `npm run db:down` and `npm run db:up`, restart Next.js if needed, then sign in again and confirm the same username remains.

Verified locally: clean `npm ci`, lint, TypeScript checks, 7 unit checks, 12 integration checks, and a production build with an intentionally unreachable database URL and unusable auth credentials. The initial migration applied to an empty PostgreSQL database, and a test member survived `db:down` followed by `db:up`. Desktop/mobile rendering and authenticated HTML/RSC privacy checks also passed. Live Google browser sign-in and Resend delivery still require your provider credentials.

With your provider credentials, also test a fresh email-code account followed by Google using the same **verified** email, then repeat in the opposite order with another test account. Both methods should reach the same member profile. An unverified Google email must not link to an existing account. Test an expired code, replaying an already-used code, three invalid attempts, an immediate resend, and a delivery failure. Confirm `/account` redirects signed-out users to `/sign-in` and members without a profile to `/onboarding/username`; username conflicts should let them try again without signing in again. A live Google flow and delivered email can only be verified with working provider credentials.

Automated auth integration tests use the actual local PostgreSQL database, an in-memory email sender, and locally signed Google test tokens with a mocked public signing-key response. They exercise Better Auth's built-in signature verification and account linking; they do not prove a live Google browser consent flow or delivery through Resend. Do not run these fixtures against production.

The login email stays in Better Auth's private records; provider names and photos are excluded from user and member profiles. Private OAuth records may retain signed provider claims. Built-in authenticated auth APIs serve the account owner's private authentication data; they are not public member responses. Member pages use a separate profile with an explicit public-field selection, a chosen username and neutral initials. PostgreSQL enforces the username rules and case-insensitive uniqueness, including concurrent submissions. Public names are never generated from login identity. There is no public member directory.

The implementation follows the [official Better Auth Prisma guide](https://better-auth.com/docs/adapters/prisma) and [email OTP controls](https://better-auth.com/docs/plugins/email-otp).

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## UI and brand colours

[shadcn/ui](https://ui.shadcn.com/docs) is configured with the Radix Nova style and Tailwind CSS variables. Add components with:

```bash
npx shadcn@latest add card input
```

The light theme is defined in `app/globals.css`:

| Colour | Hex | Theme role |
| --- | --- | --- |
| Warm plum | `#56384F` | Text, headings, links and primary buttons |
| Soft coral | `#D78B7B` | Accents and small highlights |
| Warm ivory | `#F7F1E9` | Main background and primary button text |

Use semantic classes such as `bg-background`, `text-foreground`, `bg-primary`, and `bg-accent` so components inherit the theme. The exact brand colours are also available as `bg-brand-plum`, `bg-brand-coral`, and `bg-brand-ivory` (and other Tailwind colour utilities). Coral accents use a deeper plum for readable text. The theme stays light regardless of the system colour preference.

The shared header is in `components/site-header.tsx` and uses the supplied full logo at `public/branding/sharemyfantasy-logo.png`. The browser and Apple icons are in `app/favicon.ico`, `app/icon.png`, and `app/apple-icon.png`; Next.js generates their metadata automatically.
