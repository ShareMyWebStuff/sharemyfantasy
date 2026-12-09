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
| `npm run db:reset` | Delete all local data, reapply every migration in `prisma/migrations`, then regenerate Prisma Client. |
| `npm run db:migrate -- --name describe_change` | Create and apply a development migration after a schema change. Commit the resulting migration. |
| `npm run db:deploy` | Apply committed migrations, locally or during Railway pre-deploy. |
| `npm run db:generate` | Generate the Prisma client without connecting to a database. |

`db:down` followed by `db:up` reuses the same `sharemyfantasy_postgres_data` volume. Deleting that volume is a separate data reset. The build generates Prisma Client and does not apply migrations or connect to production PostgreSQL.

To start again with an empty local database, ensure PostgreSQL is running (`npm run db:up`), then run `npm run db:reset`. This runs without a confirmation prompt and deletes all local users, usernames, sign-in sessions and age-check records before applying the migrations. It leaves `.env` and Didit's Sandbox sessions intact. The helper accepts only the loopback `sharemyfantasy` database's `public` schema, and refuses production/Railway environments. Use `npm run db:reset -- --dry-run` to check the target without changing data; restart Next.js and sign in again after an actual reset.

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

SMF-001 adds a local sandbox age gate. Protected member access stays locked in deployed/production environments; these authentication hosting notes do not enable live age verification. Do not deploy this sandbox ticket to test age checks.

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

Verified locally: clean dependency installation, lint, TypeScript checks, 41 unit checks, 21 integration checks, and a production build with an intentionally unreachable database URL and unusable auth credentials. Both committed migrations applied locally; the authentication baseline also verified an empty database and persistence across `db:down`/`db:up`. Desktop/mobile rendering and authenticated HTML/RSC privacy and age-gate checks passed. Live Google browser sign-in and Resend delivery remain manual provider checks; a real Didit hosted round trip remains unverified. Read-only Didit setup diagnostics were performed without creating sessions. The Didit sample-media limitation below must also be resolved for a sample-only capture test.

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

## Test UK age verification locally (SMF-001)

This ticket is a **local Didit sandbox pilot**. It never enables live checks or production member access. Existing usernames are retained; existing members start without an age pass. Google/email sign-in and the single-field username form are unchanged. After username selection, the server checks the current connection country: GB needs a private UK 18+ pass; unsupported or unknown countries remain locked and can sign out. An existing GB pass does not permit access after the current country changes to FR or unknown.

### Configure Didit once

1. In the [Didit Business Console](https://business.didit.me), switch to **Test mode** / the organisation's **Sandbox application**. Every live application in that organisation shares the same Sandbox. Under **Developers → API keys**, copy a Sandbox key with Sessions Read/Write, Workflows Read and Webhooks Read access. Do not use a live key.
2. Under **Workflows → New workflow → Verifying users**, create an **Adaptive Age Verification** workflow or use the available **Age Estimation (ISO/IEC 27566-1)** age-assurance template. Published age-assurance graphs are supported when every approval path runs age estimation with liveness and an 18+ document fallback is reachable; generic KYC, phone-only and age-check bypass graphs are rejected. Configure facial age estimation with liveness, a minimum age of **18**, and an ID fallback for uncertain/young-looking estimates. Use a challenge age of **25** initially and configure the borderline band to send estimates below that challenge age to the document fallback. Configure liveness to review/decline low scores; the app independently requires an Approved liveness report with score at least 70. For the document fallback, require authentic document verification, minimum age **18** globally and in every allowed-country override, and the automatic document-to-selfie face match (the app also requires Approved face match with score at least 60). Set confirmed document age below 18 to **Decline**. Do not approve an inconclusive estimate or route it to an unconditional Approved outcome. [Age estimation and fallback](https://docs.didit.me/core-technology/age-estimation/overview), [configuration fields](https://docs.didit.me/management-api/workflows/feature-configs).
3. Publish the workflow. Copy its **stable Workflow ID** and **published version number** from workflow details/version history into `DIDIT_UK_WORKFLOW_ID` and `DIDIT_UK_WORKFLOW_VERSION`. Keep that published version immutable; changing the version or challenge age invalidates the app's previous policy pass. `AGE_VERIFICATION_CHALLENGE_AGE` must match the chosen challenge age. A generic `Approved` status is insufficient: the server also requires the expected session, opaque member reference, Sandbox environment, pinned workflow and actual simulated adult age/liveness or document/facematch evidence. The app immediately discards the raw age evidence.
4. The code first proves the key's application mode using the read-only **`GET /v3/webhook/destinations/`** response, then reads the sandbox scenario catalog. Each destination must report `environment: "sandbox"`. If there are no destinations, add a **disabled** destination in the Sandbox Console, using a non-receiving HTTPS URL you control, such as `https://www.sharemyfantasy.com/didit-sandbox-unused`, and leave delivery disabled. No receiver, publicly exposed webhook or tunnel is needed: this destination is only mode metadata. An empty response, missing permission, live key or unavailable mode check leaves the app locked. Catalog access or an application name alone is not proof of mode. This follows Didit's [sandbox proof procedure](https://docs.didit.me/integration/integration-prompt).
5. Set the browser callback to **`http://localhost:3000/onboarding/age-verification/return`**. The app supplies it when creating a session. Didit documents HTTP and HTTPS browser callbacks; if the Sandbox application has an allowed-domains list, add the exact origin **`http://localhost:3000`** (scheme, hostname and port all matter). A workflow-default callback outside that allowlist will not redirect. This browser return is not a webhook. [Callback and session-create requirements](https://docs.didit.me/sessions-api/create-session).

Use only Didit sample documents/test data. Didit's current sandbox docs explicitly say that **there is no sample selfie**: hosted liveness captures and stores camera media even though the result is simulated. Do not upload real IDs or personal/biometric media for this ticket. A camera-free sandbox status simulation does not exercise capture and will remain locked if it lacks the required per-check age/liveness evidence. If the hosted workflow cannot provide a sample-only capture path, the full hosted adult pass remains a manual provider limitation to confirm with Didit; automated fixtures below exercise it without collecting real media. [Sandbox media limitations and simulations](https://docs.didit.me/integration/sandbox-testing).

### Run on Windows PowerShell

Use the existing root `.env` and keep the working Google/Resend settings. Add:

```dotenv
AGE_VERIFICATION_DEV_COUNTRY=GB
AGE_VERIFICATION_CHALLENGE_AGE=25
DIDIT_API_KEY=<Sandbox application API key>
DIDIT_UK_WORKFLOW_ID=<stable adaptive age workflow UUID>
DIDIT_UK_WORKFLOW_VERSION=<published version number>
```

Then run:

```powershell
npm ci
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

Open `http://localhost:3000/sign-in`, sign in with Google or an email code, and choose a username if asked. The server sends a GB member without a pass to `/onboarding/age-verification`. Press **Start age check** once. Only this authenticated action creates a provider session; refreshing the page does not. The hosted Sandbox scenario picker remains available because the app does not preselect `sandbox_scenario`. Select the desired available test outcome, use the permitted sample data, finish, and let the browser return to localhost. The server retrieves **`GET /v3/session/{sessionId}/decision/`**; callback `status` and session parameters cannot grant a pass. A verified adult result leads to `/account`. Pending/review results keep access locked and offer a bounded recheck of the same session. Returning, already-passed GB members reach `/account` without another session.

To test **FR**, change `AGE_VERIFICATION_DEV_COUNTRY=FR`, restart Next.js and visit `/account`: the UK-only explanation and sign-out appear and zero provider sessions are created. Unset the value and leave the edge configuration absent to test **unknown**. The override works only with `NODE_ENV=development`, a loopback `BETTER_AUTH_URL`, and no Railway environment flag. It cannot unlock a production build or a deployed service.

Hosted links are requested for one hour; a confirmed private Sandbox pass lasts 24 hours. A pending attempt is not replaced just because its local timer elapses: the server must confirm a terminal provider result. An interrupted create can be retried after 30 seconds using the same opaque reference and Didit's unfinished-session idempotency. Result rechecks are limited to one per 15 seconds and never create sessions. The published workflow and Sandbox mode are attested before reserving a check or accepting a stored pass.

If **Check setup again** keeps showing the setup screen, run `npm run age:check` in PowerShell. This performs read-only checks and prints a specific safe diagnosis; it never creates a verification session. A **403 on the webhook metadata check** means the key needs Webhooks Read access (the complete integration also needs Workflows Read and Sessions Read/Write). An **empty webhook list** means the application mode cannot yet be confirmed: add the disabled Sandbox destination from step 4. Other diagnoses identify missing variables, unpublished/mismatched workflow versions, and unsupported workflow settings. Restart `npm run dev` after changing `.env`. Once setup passes, the page shows **Start age check**; clicking that button creates/resumes the hosted check and redirects to Didit. HTTP 200 from the setup action alone does not mean provider setup passed.

If **Start age check** previously stayed on the page, restart the dev server and reload before retrying. The creation-response validator now accepts the documented response without `session_kind`; an explicit conflicting kind is still rejected, and authoritative decisions must identify a user session. This matches Didit's [hosted redirect guide and Next.js example](https://docs.didit.me/integration/web-sdks/web-redirect) and [Next.js starter](https://github.com/didit-protocol/didit-full-demo). An interrupted attempt keeps its opaque reference: after its 30-second lease, **Continue age check** can reuse the same unfinished provider session. No database reset is needed. Didit's `Awaiting User` status remains pending and can be continued.

The repository currently has no trusted connection-country signal from Railway. For an authenticated edge, configure `AGE_VERIFICATION_EDGE_SECRET` on the server and have the edge **strip incoming copies and set both `x-smf-country` and `x-smf-edge-key`** using a private secret of at least 32 characters; prevent direct origin access that bypasses that edge. Without the matching secret and a recognised country the result is unknown. The app ignores arbitrary country headers, URL/form/cookie values, browser language, phone prefix, Railway region and `X-Railway-Edge`; it does not store raw IPs for this feature. This local sandbox implementation still refuses deployment-time verification even when an edge is configured.

### Scenarios and checks

- **Real Sandbox, when credentials and a permitted sample capture path are available:** select Happy path/approve; return and revisit `/account`; the same GB member must incur no new session. For a failed document-age fallback use the catalog's `decline_minimum_age` scenario. Other outcomes must be selected from the current hosted picker/catalog for the configured workflow, not an invented slug. Keep a result In Review to check the pending/recheck experience; Expired and Abandoned stay locked. A low facial estimate is inconclusive, not confirmation that someone is under 18; the configured ID fallback is the route for a genuine adult who looks young.
- **Automated fixtures, no real Didit calls:** tests cover supported/unknown countries, request authorization, another member's callback/session, duplicate starts, repeated and simultaneous callbacks, stale decisions, Sandbox/production isolation, published-workflow pinning, no proof from arbitrary Approved results, adult document fallback, inconclusive estimates, provider failures and existing usernames. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`, and `npm run build` with the local database ready. These are not a real Didit round trip.
- **Fresh scenario without deleting the database:** sign out and use a different local test login email/Google test account, then choose a new username. Do not erase members or remove the PostgreSQL volume. Use the current check's retry/restart controls for recoverable inactive attempts; a new member is the simplest way to repeat the complete journey.

The app stores only the private account/session reference, Sandbox scope, GB policy/version, status and timestamps. It never stores hosted links, estimated age, DOB, selfies, documents or full decision payloads. Didit-specific network calls are isolated in `lib/age-verification/didit.ts`; no Yoti integration is included.
