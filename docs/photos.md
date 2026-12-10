# Private member photos

Eligible members can manage up to six photos at `/profile/photos`, reached from **My profile → Manage photos**. JPEG, PNG and WebP uploads are limited to 10 MiB and 25 million decoded pixels. The server rejects animations and unsupported/corrupt images, corrects orientation, and replaces the upload with a metadata-free WebP image (up to 1600 pixels on its longest edge) and thumbnail (up to 320 pixels). EXIF, GPS, IPTC, ICC and XMP metadata and the original upload are discarded. Google avatars and Didit media are never imported.

Every upload starts as **Only me**. The first successful upload becomes the main photo. Later uploads leave the current choice unchanged; deleting the main photo returns the avatar to initials until the member chooses another. Main-photo selection never changes its audience. Profile text also starts private, with [separate per-detail sharing controls](profiles.md); sharing text never grants photo access. A block in either direction denies protected photo delivery as well as member profile access.

Choose **Only me**, **Selected members**, or **All verified members** separately for each photo, then choose **Save audience**. Selected members are added by exact public username and stored as stable member IDs. There is no browsable account directory. Leaving Selected members clears old grants. **Shared with me** provides individual shares; **Copy photo link** opens an authenticated viewer for saved member-visible photos. All verified members means current member-area eligibility, not verification of the photo or the person pictured.

Processed images, thumbnails and avatars use the same current server-side access policy. Signed-out, ineligible and unauthorized viewers receive an indistinguishable unavailable response. Business membership and platform Admin status grant no extra access. Every protected byte response uses `private, no-store`; photos bypass Next.js image optimisation and never receive public or signed object URLs. Revoking access/deleting a photo blocks the next request to an old URL. Someone who previously saw a photo may already have saved a copy.

## Local development: Garage

Docker Compose includes an optional, private, single-node [Garage v2.6.0](https://garagehq.deuxfleurs.fr/documentation/quick-start/) service. Only its S3 API is published, on `127.0.0.1:3900`; RPC/admin/website ports are not published. The fixed dummy credentials below are for this local container only. Named volumes preserve photo bytes across stops. PostgreSQL remains responsible for ownership, audience, grants, upload status and the main-photo choice.

Add the following block to the existing root `.env` if it predates these settings. Do not create another environment file or overwrite existing authentication/Didit settings.

```dotenv
AWS_ENDPOINT_URL_S3=http://127.0.0.1:3900
AWS_REGION=garage
BUCKET_NAME=sharemyfantasy-photos
AWS_ACCESS_KEY_ID=GK00000000000000000000000000000001
AWS_SECRET_ACCESS_KEY=0000000000000000000000000000000000000000000000000000000000000002
PHOTO_STORAGE_FORCE_PATH_STYLE=true
```

From Windows PowerShell in the repository root, with Docker Desktop's Linux engine running:

```powershell
npm run photos:up
npm run photos:check
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

`photos:up` starts only the optional storage service and waits for its bucket health check. `photos:check` uses Sharp and the real S3 SDK to upload, compare, anonymously reject and delete a synthetic processed image and thumbnail. It does not access PostgreSQL or existing member photos and refuses remote, Railway or production targets. It reads root `.env`, respecting existing shell variables. Port 3900 must be free. HTTP endpoints are accepted only on loopback in development/test, outside Railway; deployed storage must use HTTPS.

```powershell
npm run photos:down
```

This stops only Garage and preserves its named volumes. Use `npm run db:down` separately for PostgreSQL. Do not delete only the photo volumes while retaining live photo metadata: that would leave references to missing bytes. A database reset removes photo metadata along with other local data; it does not erase stored object bytes. Local single-node Garage has no redundancy and is not the production storage setup.

## Railway private bucket

Create a **Bucket** in the same Railway environment as the web service. Use a separate test environment/bucket for simulated Sandbox members. The [Railway storage-bucket documentation](https://docs.railway.com/storage-buckets) lists the actual bucket variables and URL style. For a bucket service named `Bucket`, add these variable references to the web service (replace `Bucket` with its actual service name):

```text
AWS_ENDPOINT_URL_S3=${{Bucket.ENDPOINT}}
AWS_REGION=${{Bucket.REGION}}
BUCKET_NAME=${{Bucket.BUCKET}}
AWS_ACCESS_KEY_ID=${{Bucket.ACCESS_KEY_ID}}
AWS_SECRET_ACCESS_KEY=${{Bucket.SECRET_ACCESS_KEY}}
PHOTO_STORAGE_FORCE_PATH_STYLE=false
```

Use the `BUCKET` value, not the display name or `RAILWAY_BUCKET_NAME`. Current Railway buckets use the base HTTPS endpoint `https://t3.storageapi.dev` and virtual-hosted URLs, so path style is false. An older bucket may require path style: follow its Credentials tab and set the flag to true if specified there. Keep the bucket private and credentials server-side. Do not create `NEXT_PUBLIC_` copies, public bucket access, presigned delivery URLs or direct browser uploads. The browser talks only to this application's protected routes, so bucket CORS settings are unnecessary. The application uses the bucket's default private permissions and sends no object ACL header.

Apply migrations during the existing pre-deploy step (`npm run db:deploy`), then deploy the normal production build. Configure credentials in Railway, never in source control. Missing/unreachable storage produces a recoverable upload failure without publishing a broken photo. Upload reservations count toward the six-photo limit; unfinished uploads are expired and their objects retried for cleanup by the normal management journey. Deletions remove database access before object cleanup, so storage failures cannot restore a deleted photo.

These storage settings do not enable live age verification. Hosted Didit Sandbox checks remain simulated; production launch still requires the separate live-verification work and deployment checks.

## Two-account PowerShell/browser walkthrough

1. Run the local commands above. Use two separate browser profiles, or Edge and Chrome, for Alice and Ben. Choose distinct usernames and complete the existing UK Sandbox onboarding with test accounts. Use a guest browser profile for signed-out checks; private windows of the same browser can share a session. Use a synthetic JPEG/PNG/WebP with no personal content.
2. As Alice, open **My profile → Manage photos**, upload the fixture and confirm **Only me**, **Main photo**, and the photo avatar. Copy the protected image and thumbnail request URLs from the browser's Network panel. Ben and the signed-out window must receive no image from either URL.
3. Alice chooses **Selected members**, adds Ben's exact username, and chooses **Save audience**. Ben reloads **Shared with me**, opens the photo, and refreshes its thumbnail/full URLs. Alice removes Ben and saves; Ben's same URLs and viewer link must stop working after reload.
4. Alice saves **All verified members**; Ben can open the copied photo link while eligible. Save **Only me** and reload Ben's old link: it must fail again. Making this private photo main must leave Ben with initials wherever Alice's avatar appears. Alice's private profile text remains unavailable to Ben throughout.
5. Upload another photo, change main, and cancel then confirm deletion. Deleting the current main returns to initials without promoting the other photo. Try six photos, a seventh, an unsupported file and an oversize file; check busy/error/success feedback on phone and keyboard. Sign out Ben before retrying an old URL.

For the full acceptance scenario, add Charlie in a third signed-in browser profile: Charlie cannot open Ben-only shares, can open All verified members while eligible, and loses access when it returns to Only me. Expire/revoke a disposable member's existing age pass and retry an already-open image URL to verify the current eligibility gate. Do not alter real members' verification records for this check.

## Automated verification

Run the normal checks after configuring local PostgreSQL; integration tests create their own disposable database and use synthetic photo objects:

```powershell
npm test
npm run test:integration
node scripts/check-photo-migration.mjs
npm run typecheck
npm run lint
npm run build
```

`photos:check` independently verifies real local S3 compatibility. Processing tests verify actual decode, animation/multipicture rejection, pixel/file bounds, orientation and removal of embedded metadata. Storage tests cover private writes, fixed keys, bounded streams, failures and deadlines; CLI tests check module startup and rejection of production/remote targets. Full three-member browser and production-deployment results must be reported separately from fixture-based tests.

Verified for this change: **122 unit tests and 72 PostgreSQL integration checks passed**, together with fresh migration deployment/status/drift, the populated photo/profile/business migration-preservation checks, typecheck, lint and the production build. The real Garage Compose service passed startup, health, processed-image/thumbnail round trips, unsigned-access denial and deletion in disposable storage.

Browser checks used Alice, Ben and Charlie with a disposable database, synthetic images, test email delivery, a mocked Didit provider and disposable S3 transport. They passed private/shared/all-verified permissions, explicit audience saves, old-URL revocation, expired/unsupported-country/signed-out denial, private main-photo fallback, six-photo and concurrent-main limits, deletion/Cancel, metadata removal, private-text isolation, keyboard controls and desktop/320px layouts. Loaded-image dimensions and sampled pixels confirmed actual rendering. A separate built-production-server check confirmed generic uncached guest denials for all variants and rejection of private URLs by Next.js image optimisation while public branding still works.

The working database and `.env` were unchanged. Railway bucket credentials/connectivity and the real deployed email/Didit journey still require verification in the intended deployment environment.
