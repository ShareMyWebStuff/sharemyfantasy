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

Open [http://localhost:3000](http://localhost:3000), choose **Sign in**, then test email and Google sign-in. PostgreSQL runs in Docker; Next.js runs on your computer. Private photos optionally add Garage in Docker, as described below. On macOS/Linux, replace `Copy-Item .env.example .env` with `cp .env.example .env`; the npm commands are the same.

If port 5432 is in use, set `POSTGRES_PORT=5433` **and** change the port in `.env`'s `DATABASE_URL` to `5433` before starting the database. The port is bound to `127.0.0.1`, not exposed to your network. Local database defaults are for development; production uses Railway's generated credentials.

| Command | Purpose |
| --- | --- |
| `npm run db:up` | Start PostgreSQL 17 in the background and wait for its `pg_isready` health check. |
| `npm run db:down` | Stop/remove the local database container, preserving its named data volume. |
| `npm run db:reset` | Delete all local data, reapply every migration in `prisma/migrations`, then regenerate Prisma Client. |
| `npm run db:migrate -- --name describe_change` | Create and apply a development migration after a schema change. Commit the resulting migration. |
| `npm run db:deploy` | Apply committed migrations, locally or during Railway pre-deploy. |
| `npm run db:generate` | Generate the Prisma client without connecting to a database. |
| `npm run db:check` | Apply migrations, check their status and check schema drift on a fresh disposable local database, then remove it. |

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

The age gate supports local Sandbox testing and explicitly enabled Railway Sandbox testing. A deployed service stays locked unless `AGE_VERIFICATION_MODE=railway-sandbox`, a public HTTPS `BETTER_AUTH_URL`, Railway's runtime environment flag and a confirmed Didit Sandbox key are all present. Live age verification is not implemented. Use a separate Railway test environment/database while testing simulated approvals; the hosted setup is described below.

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

`npm run test:integration` and `npm run db:check` load the root `.env` only to reach local PostgreSQL. Each run creates a separate `sharemyfantasy_test_<random identifier>` database, applies every migration and checks for schema drift, then removes only the database it created. Your local PostgreSQL role needs `CREATE DATABASE` permission (the Compose default has it). The tests refuse a normal developer database or a remote/production target; no reset or truncation of your existing database is used. For a manual persistence check, create a local test member, run `npm run db:down` and `npm run db:up`, restart Next.js if needed, then sign in again and confirm the same username remains.

The authentication baseline verified an empty database and persistence across `db:down`/`db:up`. Desktop/mobile rendering and authenticated HTML/RSC privacy and age-gate checks were exercised. Live Google browser sign-in and Resend delivery remain manual provider checks; a real Didit hosted round trip remains unverified. Read-only Didit setup diagnostics were performed without creating sessions. The Didit sample-media limitation below must also be resolved for a sample-only capture test.

With your provider credentials, also test a fresh email-code account followed by Google using the same **verified** email, then repeat in the opposite order with another test account. Both methods should reach the same member profile. An unverified Google email must not link to an existing account. Test an expired code, replaying an already-used code, three invalid attempts, an immediate resend, and a delivery failure. Confirm `/dashboard` redirects signed-out users to `/sign-in` and members without a profile to `/onboarding/username`; username conflicts should let them try again without signing in again. A live Google flow and delivered email can only be verified with working provider credentials.

Automated auth integration tests use real PostgreSQL in a fresh disposable database, an in-memory email sender, and locally signed Google test tokens with a mocked public signing-key response. They exercise Better Auth's built-in signature verification and account linking; they do not prove a live Google browser consent flow or delivery through Resend.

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

This is a **Didit Sandbox pilot**, supporting localhost and an explicit Railway HTTPS test mode. It never enables live Didit checks. Existing usernames are retained; existing members start without an age pass. Google/email sign-in and the single-field username form are unchanged. After username selection, the server checks the current connection country: GB needs a private UK 18+ Sandbox pass; unsupported or unknown countries remain locked and can sign out. An existing GB pass does not permit access after the current connection country changes to FR or unknown.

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
AGE_VERIFICATION_MODE=local-sandbox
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

Open `http://localhost:3000/sign-in`, sign in with Google or an email code, and choose a username if asked. The server sends a GB member without a pass to `/onboarding/age-verification`. Press **Start age check** once. Only this authenticated action creates a provider session; refreshing the page does not. The hosted Sandbox scenario picker remains available because the app does not preselect `sandbox_scenario`. Select the desired available test outcome, use the permitted sample data, finish, and let the browser return to localhost. The server retrieves **`GET /v3/session/{sessionId}/decision/`**; callback `status` and session parameters cannot grant a pass. A verified adult result leads to `/dashboard`. Pending/review results keep access locked and offer a bounded recheck of the same session. Returning, already-passed GB members reach `/dashboard` without another session.

To test **FR**, change `AGE_VERIFICATION_DEV_COUNTRY=FR`, restart Next.js and visit `/dashboard`: the UK-only explanation and sign-out appear and zero provider sessions are created. Unset the value and leave the edge configuration absent to test **unknown**. The override works only with `NODE_ENV=development`, a loopback `BETTER_AUTH_URL`, and no Railway environment flag. It cannot unlock a production build or a deployed service.

Hosted links are requested for one hour; a confirmed private Sandbox pass lasts 24 hours. A Railway pass is also scoped to the hosted mode and its canonical HTTPS origin, so a copied localhost pass or a pass for another website does not unlock it. A pending attempt is not replaced just because its local timer elapses: the server must confirm a terminal provider result. An interrupted create can be retried after 30 seconds using the same opaque reference and Didit's unfinished-session idempotency. Result rechecks are limited to one per 15 seconds and never create sessions. The published workflow and Sandbox mode are attested before reserving a check or accepting a stored pass.

If the configured workflow ID, pinned workflow version or challenge age changes, a previous attempt or pass cannot unlock the account. Once the new Sandbox configuration is confirmed, the age screen shows **Start a new age check**. Only pressing that button replaces the specific old attempt with a new opaque reference under the current policy; simultaneous tabs converge on one replacement. Old callbacks, decisions and interrupted-create writes cannot update the replacement. Viewing the page or checking the result creates no session. A genuine setup error still shows its setup diagnosis instead of a policy-change prompt.

Browser returns are correlated using exactly one valid `verificationSessionId` matching the current member's stored session. An old, foreign, missing, malformed or duplicate session parameter causes a read-only landing redirect, with no decision poll or update of a replacement attempt. The callback's `status` never grants access; a matching return still requires the authoritative server-side decision. The explicit **Check result** action continues to check the member's current session.

If **Check setup again** keeps showing the setup screen, run `npm run age:check` in PowerShell. This performs read-only checks and prints a specific safe diagnosis; it never creates a verification session. A **403 on the webhook metadata check** means the key needs Webhooks Read access (the complete integration also needs Workflows Read and Sessions Read/Write). An **empty webhook list** means the application mode cannot yet be confirmed: add the disabled Sandbox destination from step 4. Other diagnoses identify missing variables, unpublished/mismatched workflow versions, and unsupported workflow settings. Restart `npm run dev` after changing `.env`. Once setup passes, the page shows **Start age check**; clicking that button creates/resumes the hosted check and redirects to Didit. HTTP 200 from the setup action alone does not mean provider setup passed.

If **Start age check** previously stayed on the page, restart the dev server and reload before retrying. The creation-response validator now accepts the documented response without `session_kind`; an explicit conflicting kind is still rejected, and authoritative decisions must identify a user session. This matches Didit's [hosted redirect guide and Next.js example](https://docs.didit.me/integration/web-sdks/web-redirect) and [Next.js starter](https://github.com/didit-protocol/didit-full-demo). An interrupted attempt keeps its opaque reference: after its 30-second lease, **Continue age check** can reuse the same unfinished provider session. No database reset is needed. Didit's `Awaiting User` status remains pending and can be continued.

In Railway Sandbox mode, the app automatically looks up Railway's `X-Real-IP` using the explicit-IP [Country.is endpoint](https://country.is/), with support for public IPv4, IPv6 and IPv4-mapped IPv6. [Railway documents `X-Real-IP` as the client's address](https://docs.railway.com/networking/public-networking/specs-and-limits). Requests must reach the app through Railway's public edge; keep direct origin access unavailable. The app ignores arbitrary country headers, `X-Forwarded-For`, browser language, phone prefixes, Railway region and `X-Railway-Edge`.

Country.is needs no API key and currently permits free commercial use. Only the IP and country response fields are used; no location, city, identity or account data is requested. The service receives the connection IP. The app does not log or persist the raw IP for this feature: its bounded in-memory cache uses salted hashes, expires known results after 60 seconds and failures after 5 seconds, and coalesces concurrent lookups. A three-second timeout, malformed/mismatched response, private address, missing trusted IP, rate limit or lookup outage returns unknown and keeps access locked. IP geolocation describes the connection's exit country; VPNs and roaming can affect it.

If you place another proxy/CDN in front of Railway, `X-Real-IP` may identify that proxy instead of the visitor. Configure that edge to **strip incoming copies and set both `x-smf-country` and `x-smf-edge-key`**, and set `AGE_VERIFICATION_EDGE_SECRET` on the server to its private secret of at least 32 characters. This authenticated country assertion takes precedence; a configured secret with missing/invalid headers fails closed instead of locating the proxy. Leave this secret **empty for direct Railway traffic**. A secret value in Railway alone does not create proxy headers.

### Scenarios and checks

- **Real Sandbox, when credentials and a permitted sample capture path are available:** select Happy path/approve; return and revisit `/dashboard`; the same GB member must incur no new session. For a failed document-age fallback use the catalog's `decline_minimum_age` scenario. Other outcomes must be selected from the current hosted picker/catalog for the configured workflow, not an invented slug. Keep a result In Review to check the pending/recheck experience; Expired and Abandoned stay locked. A low facial estimate is inconclusive, not confirmation that someone is under 18; the configured ID fallback is the route for a genuine adult who looks young.
- **Automated fixtures, no real Didit calls:** tests cover supported/unknown countries, request authorization, another member's callback/session, duplicate starts, repeated and simultaneous callbacks, stale decisions, Sandbox/production isolation, published-workflow pinning, no proof from arbitrary Approved results, adult document fallback, inconclusive estimates, provider failures and existing usernames. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`, and `npm run build` with the local database ready. These are not a real Didit round trip.
- **Fresh scenario without deleting the database:** sign out and use a different local test login email/Google test account, then choose a new username. Do not erase members or remove the PostgreSQL volume. Use the current check's retry/restart controls for recoverable inactive attempts; a new member is the simplest way to repeat the complete journey.

The app stores only the private account/session reference, Sandbox scope, GB policy/version, status and timestamps. It never stores hosted links, estimated age, DOB, selfies, documents or full decision payloads. Didit-specific network calls are isolated in `lib/age-verification/didit.ts`; no Yoti integration is included.

## Test Didit Sandbox on a public Railway website

Deploy the normal production build (`npm run build`, then `npm start`) with these **server-side Railway Variables**. Keep the normal Next.js production runtime; never expose these values through `NEXT_PUBLIC_` variables.

```dotenv
AGE_VERIFICATION_MODE=railway-sandbox
BETTER_AUTH_URL=https://your-public-website.example.com
DIDIT_API_KEY=<Sandbox application API key>
DIDIT_UK_WORKFLOW_ID=<published Sandbox age workflow stable UUID>
DIDIT_UK_WORKFLOW_VERSION=<published version number>
AGE_VERIFICATION_CHALLENGE_AGE=25
```

Replace the example URL with the actual HTTPS origin serving the app. Railway supplies `RAILWAY_ENVIRONMENT_ID` automatically; no additional country API key is needed. Keep the existing database, auth-secret, Google and Resend variables. Leave `AGE_VERIFICATION_EDGE_SECRET` empty unless an authenticated proxy is configured. `AGE_VERIFICATION_DEV_COUNTRY` is ignored on Railway.

1. In the Didit **Sandbox application**, allow the exact website origin under redirects/allowed domains if an allowlist is configured. The app derives the browser return URL as `https://your-public-website.example.com/onboarding/age-verification/return`; no separate callback environment variable is required. Keep the disabled webhook destination used for Sandbox-mode metadata and the existing API key permissions. No public webhook receiver is needed.
2. Register the website's `/api/auth/callback/google` address with Google if testing sign-in on a new test hostname. Apply migrations with the existing Railway pre-deploy `npm run db:deploy`, then redeploy after changing variables.
3. Optionally run `npm run age:check` from Railway's runtime shell. This is read-only and confirms the provider/workflow configuration; it reports the configured country source, but a real visitor request is needed to determine that visitor's country.
4. Sign in on the public website from your phone. A GB connection reaches a **Hosted sandbox testing** page. Only **Start age check** creates a Didit session; its hosted scenario picker stays available. Use the sample-data policy above. A confirmed simulated adult result returns to `/dashboard` and its private invitation dashboard.
5. Test a non-GB connection and unavailable/invalid country results: both keep protected content locked and start no session. Changing the hostname or switching between local and hosted modes requires a new scoped age check. Removing/invalidating the mode setting blocks access even for an existing Sandbox approval.

The only supported modes are localhost development and explicit `railway-sandbox`. `disabled`, `live`, unrecognised values, insecure or internal origins, absent Railway runtime metadata or a live Didit key cannot enable verification. Sandbox results remain labelled as simulated and cannot establish live eligibility. Actual use of real live checks requires a separate implementation.

Hosted-mode verification passed against the actual production build served over a test HTTPS origin with secure cookies and disposable PostgreSQL. Simulated Railway/Didit/Country.is responses exercised UK IPv4 and mobile IPv6 Start/return/member-area journeys, non-UK/unknown/lookup-failed requests, spoofed headers, disabled mode and live-key rejection. Separate real Country.is lookups of three public test addresses passed (UK IPv4, the service's documented IPv4 example and public IPv6). No real visitor IP was used for these checks, and no real Didit session or Railway deployment was created.

## Private invitation drafts (SMF-002)

The canonical personal member landing page is `/dashboard`. The legacy `/account` URL forwards there; the destination still enforces sign-in, username onboarding and current age/country eligibility. Ordinary email-code and Google sign-in, username completion and successful age-verification returns lead to `/dashboard`. The allowlisted `/business` and `/admin` sign-in destinations retain their separate access checks. Invitation URLs remain `/invitations` and `/invitations/[id]` despite their internal member route group.

After successful onboarding, `/dashboard` is the member dashboard and greets the member by their public username. With no drafts, its primary action is **Create your first invitation**, with a reminder that drafts are private. With drafts, it shows the most recently updated title and last-saved date, with **Continue editing** opening that draft directly. **My invitations** and **Create another invitation** are secondary links; sign-out is available through **My profile**. The dashboard reads only the authenticated member's latest draft ID, title and update timestamp. Saving or deleting a draft also refreshes `/dashboard`, so deleting the final draft restores the first-invitation prompt.

An eligible member can create a private draft, save it, return to edit it, or delete it after confirmation. These routes require a current UK Sandbox age pass on every page request and every save/delete action:

| Route | Purpose |
| --- | --- |
| `/invitations` | Only the signed-in member's drafts, most recently updated first. |
| `/invitations/new` | Create a draft. |
| `/invitations/[id]` | Reopen and edit an owned draft. |
| `/invitations/[id]/delete` | Confirm deletion or choose Cancel to keep the draft. |

Title and description are optional individually, but both cannot be blank after trimming. The server enforces 120 title characters and 3,000 description characters, matching the form limits. An empty title appears as **Untitled invitation**. Content is plain text, never HTML. The editor states **Only you can see this draft.** Explicit snapshot sharing and member responses are described in [member invitation sharing](docs/invitations.md); saving a draft alone never publishes it.

The additive `20261209120000_invitation_drafts` migration creates a private `invitation_draft` table related to `MemberProfile`; it does not change existing usernames or age records. All list/detail/update/delete queries include the authenticated member's profile ID. Foreign and missing drafts have the same not-found result. Draft content is excluded from URLs, metadata, logs and shared caches.

### Test locally in Windows PowerShell

With Docker Desktop running and the existing root `.env` configured, run:

```powershell
npm run db:up
npm run db:deploy
npm run db:generate
npm run age:check
npm run dev
```

1. Sign in at `http://localhost:3000/sign-in`, keep or choose your username, and complete the age check using a suitable Didit sample-only scenario. A real hosted approval remains subject to the sample-media limitation described above. If the policy changed, choose **Start a new age check**; refreshing alone must not start one.
2. From `/dashboard`, choose **Create your first invitation** (or **Create another invitation** if you already have drafts). Try saving both fields blank; enter only a description and save. Return to `/dashboard`: it should show **Untitled invitation**, a last-saved date and **Continue editing**. The list is available through **My invitations**.
3. Sign out, sign back in with the same member and valid pass, reopen the draft, add a title and save. Open **Delete draft**, choose **Cancel** and confirm it is still present. Then confirm deletion and check the list feedback.
4. Repeat with another verified test member: their list must be separate and the first member's draft URL must show the same not-found result as a nonexistent ID. A save or delete after the member's age pass expires or its policy changes must redirect to age onboarding and leave the draft unchanged.

Run `npm run db:check`, `npm test`, `npm run test:integration`, `npm run typecheck`, `npm run lint` and `npm run build` for automated verification. The migration and integration commands use fresh disposable databases and never reset your developer database. Browser checks that use simulated Didit responses establish app behaviour only; they do not establish a real hosted Didit return or adult approval.

Verification for these changes: **80 unit tests and 40 PostgreSQL integration checks passed**, together with fresh migration deployment/status/schema-drift checks, TypeScript, ESLint and the production build. The first build could not download the existing Google fonts in the restricted environment; it passed after network access was enabled. The browser journey passed create/reopen/edit/cancel/delete, sign-out/sign-in persistence, foreign/missing direct requests and action replays, malformed IDs, ignored owner overrides, and unchanged drafts after eligibility expired. Separate callback checks confirmed that only a matching current session polls and that old/foreign/invalid returns leave its replacement untouched. Dashboard checks passed empty/returning states, last-edit ordering, narrow private summaries, two-member isolation, and restoration of the first-invitation action after the final deletion and client navigation. Browser checks used simulated Didit responses and disposable databases; no development age bypass was added.

Didit results are separate: **real read-only Sandbox setup passed** (`npm run age:check`); **real hosted browser return remains unverified**; **real hosted adult approval remains unverified**, because a suitable sample-only hosted capture path has not been established. The application supports the explicit Railway Sandbox mode described above; the actual deployed website and mobile-network round trip still need manual verification after deployment. Your existing developer database was not reset or migrated during verification.

## Account roles and business applications

The installed Better Auth **1.7.30** [Admin](https://better-auth.com/docs/plugins/admin) and [Organization](https://better-auth.com/docs/plugins/organization) plugins are configured alongside the existing Google and email-code authentication. Their installed types and implementation were checked when adding the schema and permissions.

- The ordinary platform role is `user`, displayed as **Member**. Existing accounts receive this default through the additive migration, and both registration methods create ordinary users. No first-user promotion occurs.
- **Admin** is explicitly granted to an existing verified, non-banned user by immutable user ID using the operator command below. Admin permissions cover business application review only. Generic user administration, web role grants and impersonation endpoints are disabled.
- **Venue Partner** means current membership of a business, independent of platform role. Businesses use Organization records and their `owner`/`member` roles, displayed as **Owner**/**Staff**. A person can belong to several businesses; each business can have several staff.
- Business authentication does not create a `MemberProfile` or publish a dating identity. Entering `/dashboard` or invitation routes still requires the same username, country and age eligibility as before, including for Admins and Venue Partners. Administration never grants access to another person's private drafts.

The homepage keeps **Join free** as its main member CTA and adds **List your venue or holiday** in the footer. `/business` sends a guest to `/sign-in?next=%2Fbusiness`; Google and email-code sign-in both return there. Only the fixed `/business` and `/admin` destinations are accepted by the sign-in return parameter. Other values retain the normal `/dashboard` onboarding journey.

An authenticated contact can **Apply to list your business**, choosing hotel/venue, holiday provider or commercial event organiser. The page shows their own applications and statuses. A retry for the same applicant and normalized business name returns the original application, including its reviewed status; it does not replace the request or reset its timestamps. Different business names allow the same person to apply for more than one business.

An Admin can approve or decline a pending application. Approval locks the request and checks current Admin access, then creates the Organization, applicant's owner membership and approved status in one PostgreSQL transaction. Concurrent clicks and repeated approval cannot create duplicate businesses; a conflicting terminal decision cannot overwrite the original review. Ordinary users cannot call an alternate Organization creation endpoint: both the plugin's user creation setting and its server creation hook reject that path. Generic `/api/auth/admin/*` and `/api/auth/organization/*` endpoints are closed; application actions expose only the scoped operations implemented here.

Business pages fetch the specific organization through the signed-in person's current membership. An active-organization session field or submitted business ID grants no access by itself. Only that business's owner can add an existing verified contact as **Staff**, using the contact ID shown on their private `/business` page, or remove staff. These actions cannot add owners, remove owners, change platform roles or operate on another business. Removing staff revokes access on their next request, including with an old active-organization ID. Business screens show business names and roles, without dating usernames, personal email addresses or invitation content. The owner-only staff panel uses private contact IDs rather than an email directory.

There are no public venue listings, payments, bookings, advertising, email staff invitations or moderation queues in this release. Moderator is not an implemented role.

### Added routes

| Route | Access and purpose |
| --- | --- |
| `/business` | Verified login; apply, check own status, select an owned/staff business and copy your private business contact ID. |
| `/business/[id]` | Current membership in this specific business; shows business name and own role. |
| `/business/[id]/staff` | Current owner of this specific business; add existing verified contacts and remove staff. |
| `/admin` | Current platform Admin only; review business applications. |

### Windows PowerShell walkthrough

1. With the existing root `.env` configured and PostgreSQL running, apply the new additive migration and regenerate Prisma. Restart any development server after these commands. Do not use a database reset to install these changes.

   ```powershell
   npm run db:deploy
   npm run db:generate
   npm run dev
   ```

2. Open `http://localhost:3000/business` and sign in with the intended operator's email code or Google account. Copy **Your business contact ID**. This is the immutable user ID; an email address or public username is not accepted by the grant command. In a second PowerShell terminal, replace the placeholder and run:

   ```powershell
   npm run auth:grant-admin -- --user-id 'copied-verified-user-id'
   ```

   This is an operator-only database command; keep it on a trusted server/terminal. It safely repeats for the same verified ID and refuses unknown, unverified or banned users. It changes no business ownership or member eligibility. On Railway, run it in the service's runtime shell against that service's configured database. No automatic role grants are part of deployment.

3. In another browser/private window, sign in at `/business` as the applicant. Enter a business name and type, submit, and check **Awaiting review**. Submit the same name again to confirm there is still one application. Choosing a dating username or completing an age check is not required to apply.

4. As the operator, reload `http://localhost:3000/admin` and approve the application. Try a second application with a different name and decline it to check both outcomes.

5. As the applicant, choose **Check application status** at `/business`. Open the approved business and confirm **Venue Partner** and **Owner**. The declined application remains visible with its status. Use a colleague's own business contact ID to add them from **Manage staff**; check they see **Staff**, cannot manage staff themselves, and lose access after removal. Follow **Personal member area** to confirm the ordinary username and age/country gates still apply.

### Verification

Run the normal checks and the populated-database upgrade check:

```powershell
npm test
npm run test:integration
node scripts/check-business-migration.mjs
npm run typecheck
npm run lint
npm run build
```

The integration runner verifies fresh migration deployment, committed migration status and schema drift in a disposable PostgreSQL database. The separate upgrade check creates another disposable database, applies the three earlier migrations, seeds synthetic accounts/sessions/usernames/age checks/private drafts, then verifies the new migration preserves every old column value and gives existing users ordinary access. Neither command migrates or resets the developer database. Real public email delivery, Google consent/callback configuration and Railway deployment still require the normal environment checks; no role migration changes the existing Sandbox-only age-verification limitation.

Verified for this change: **88 unit tests and 55 PostgreSQL integration checks passed**, along with migration deployment/status/drift, the populated legacy-database upgrade check, ESLint, TypeScript and the production build. Browser checks passed the footer/business sign-in return, first-time email-code registration without a dating profile, Google callback destination, all business types and duplicate submissions, the actual operator Admin command, approval/decline and replay, two-business access, owner staff management, immediate removal, direct cross-business/Admin action rejection, ordinary member age gating and private-draft read/update/delete isolation. Browser/provider tests used isolated fixtures and disposable databases; no real operator role was granted, and no developer database was migrated or reset.

## Member navigation and dashboard

The member pages use one shared navbar: the brand opens `/dashboard`, followed by **Dashboard**, **Discover**, **Messages**, **Chat rooms**, and an initials avatar with **My profile**. At phone widths the brand/profile occupy the first row and all four main links remain visible on a second row. Invitation pages highlight Dashboard as their current section. Public, sign-in, onboarding, business and Admin pages retain their separate site header.

| Route | Member interface |
| --- | --- |
| `/dashboard` | Dashboard heading, welcome by public username, and the existing private invitation summary/actions. |
| `/discover` | Explicit-consent member discovery with private POST filters and permitted-photo result cards. |
| `/account` | Legacy redirect to `/dashboard`, whose normal access checks still apply. |
| `/messages` | Messages heading only. |
| `/chat-rooms` | Chat rooms heading only. |
| `/profile` | Own username/initials, saved profile details and visibility, editing, sign-out, and the existing secondary business/Admin area links where available. |

All member destinations call `requireEligibleMember()` themselves. Invitation pages and server actions retain the same guard and owner-scoped data access. The shared navbar uses the public username for initials and, when permitted, the member's chosen photo; it is not an authorization boundary. No email address, Google name/photo or age-verification details become member identity. The `(member)` directory is a Next.js route group and adds no URL prefix. The original navigation ticket adds no database migration; Discover has its separate additive migration below.

To check locally with the existing database and Sandbox configuration, sign in normally and complete username/age onboarding. Confirm `/dashboard` is the landing page and `/account` forwards there. Visit each navbar destination; create a draft, return through Dashboard, continue editing, save, delete the final draft, and check **Create your first invitation** returns. **My profile** provides sign-out. Business sign-in with `next=/business` continues its separate application journey. Messages and chat functionality remain outside this ticket; editable profile details are described below.

Verified for the member interface: **88 unit tests and 55 PostgreSQL integration checks passed**, plus ESLint, TypeScript and the production build. Browser checks passed desktop and 320px layouts with a maximum-length username, normal email-code/username/age onboarding to `/dashboard`, the `/account` redirect, all member links and invitation screens, final-draft deletion and dashboard refresh, private HTML/RSC identity checks, and direct guest/missing-username/no-age/non-GB requests on every new protected page. An isolated business sign-in return and separate public/business/Admin headers also passed. Provider responses used test fixtures; real Google consent, public email delivery and the hosted Didit journey still need deployment verification. No schema migration was added.

## Profile details, interests and visibility

`/profile` remains the signed-in member's own profile, with the existing public username and permitted main photo or initials. **Add profile details** or **Edit profile** opens `/profile/edit`. Optional details start as **Only me**; members may explicitly choose **Show on my member profile** for each detail and interest. Saved visibility labels and **Preview shared details** show the current choices. The username retains its existing public identity treatment, and photo audiences remain independent. Sign-out and account-area links remain available. See [profile details and visibility](docs/profiles.md) for the expanded editor, viewer route and Alice/Ben walkthrough.

The five basic fields remain optional; additional identity, appearance, intimate details and interests expand on demand as described in [profile details and visibility](docs/profiles.md):

| Field | Limit |
| --- | --- |
| About me | 500 characters of plain text. |
| General area | 80 characters of manually entered plain text; a town or region is enough. |
| Pronouns | 40 characters of plain text. |
| What I'm here for | Up to three: Conversation, Friendship, Dating, Exploring an interest, Finding people to attend events with. |
| How I like to start | Up to two: Chat here first, Meet for a coffee or drink, Meet at a social event, Decide together. |

The username is read-only in the editor. **Save changes** trims and validates the allowed details, interests and visibility settings on the server, saves them atomically, and returns to `/profile` with feedback. Validation errors retain entered form values. **Cancel** makes no database write. Blank text and unchecked groups clear earlier values and their sharing permission, and an entirely blank save returns the view to **Add profile details**. Empty fields/sections are omitted from the saved view. Text is rendered as text, including anything that looks like HTML.

The profile view, editor and save action each call `requireEligibleMember()`. The action derives the member ID from the current guard result; posted IDs, usernames and account roles are never used for ownership or updates. A member who loses eligibility after opening the editor cannot save. Explicit owner selectors read editable values; a separate viewer query returns only shared, nonempty details and interests after suspension/block checks. `publicMemberSelect` and the public identity DTO remain exactly `id` and `username`; navigation, invitation summaries, inboxes and business pages do not gain optional details. Private profile text is not logged or put in a shared cache. General area is never populated from age verification or used for eligibility.

The additive `20261209200000_private_profile_details` migration adds empty text/array defaults to existing MemberProfile records, so username-only members can immediately view and edit after migration. It preserves prior identities, roles, sessions, business memberships, age checks and invitation drafts. Database constraints back up text lengths, choice vocabularies and selection limits. Apply it without resetting the database:

```powershell
npm run db:deploy
npm run db:generate
npm run dev
```

Open `/profile` as an eligible member. Add details, save and refresh, then edit and cancel a change. Save a cleared field, then clear all fields and selections to check the initial state returns. Repeat with a second member to confirm their view and saves remain separate. `/profile/preview` shows only shared text and interests; `/members/[id]` enforces viewer eligibility, suspension and blocks. The additive `20261210010000_profile_disclosures` migration keeps all earlier values private; the later Discover migration adds separate consent as described below. Photo management is described below. Public profile URLs and partner linking remain outside this feature; messaging permissions retain their accepted-invitation requirement.

Run the normal unit/integration/typecheck/lint/build commands. `npm run test:integration` includes fresh migration deployment, migration status and schema drift in a disposable database. `node scripts/check-profile-migration.mjs` separately checks a populated database upgraded from the four earlier migrations, including the new empty defaults and preservation of all existing records. These checks never migrate or reset the working database.

Verified for editable profiles: **94 unit tests and 62 PostgreSQL integration checks passed**, together with fresh migration deployment/status/drift, the populated profile-upgrade preservation check, ESLint, TypeScript and the production build. Browser checks passed save/refresh/reopen, prepopulation, Cancel, field/all clearing, input limits and error-value preservation, keyboard use, desktop/320px layout, plaintext rendering, two-member forged-ID isolation, private-data exclusion from other surfaces, and an expired-after-opening editor save rejected without changing its stored content or timestamp. Browser authentication/age responses used fixtures; deployed Google/email delivery and the Didit journey still need environment verification. The working database was not migrated or reset during these checks.

## Discover people

`/discover` is an eligible-member search using explicit listing and per-field/interest consent. Members can search without listing themselves. Required filters narrow results; preferred filters order only permitted matches. Search selections stay in POST bodies and are not saved. Result cards contain usernames, independently permitted main photos or initials, and View profile.

The additive `20261210020000_member_discovery` migration leaves existing members unlisted and their shared profile links working. See [Discover consent, matching, checks and the Alice/Ben PowerShell walkthrough](docs/discovery.md). No new environment variables are required. Photo grants and accepted-invitation messaging permissions are unchanged.

## Private profile photos

Eligible members can add up to six photos, choose their main photo and save a separate audience for each at `/profile/photos`. New photos start as **Only me**. Profile text has independent visibility settings; sharing text never grants photo access. Processed images, thumbnails and avatars use protected, uncached routes with current member eligibility, photo-permission and both-direction block checks.

See [private-photo setup and testing](docs/photos.md) for the optional local Garage service (`npm run photos:up`, `npm run photos:check`), exact Railway bucket variables, storage behavior and the Windows PowerShell two-account walkthrough.

## Shared member invitations

Eligible members can explicitly share a saved invitation snapshot, browse active invitations and express interest. Owners accept or decline pending responses; participants can return to **My responses** to see the decision. Withdrawal removes shared content and closes responses while preserving the private draft. Saving later draft edits does not change an already-shared snapshot.

See [member invitation setup, verification and the Alice/Ben walkthrough](docs/invitations.md). The additive sharing migration must be applied with `npm run db:deploy`; no new environment variables are needed. Better Auth business organisation invitations remain separate.

## Private member messages

Accepted invitation responses offer **Open conversation** to both participants. `/messages` contains their inbox and `/messages/[id]` provides text messages, Refresh and bounded earlier history. One member pair has one thread, including later acceptances with reversed roles. Withdrawal or deletion of an invitation does not remove an existing conversation.

Either member can block messaging in both directions or report a received message. `/admin/message-reports` gives existing authorised Admins only the reported evidence and a **Mark reviewed** action, without private thread access. See [messaging setup and the Alice/Ben PowerShell walkthrough](docs/messages.md). Apply the additive messaging migration with `npm run db:deploy`; no new environment settings are required.
