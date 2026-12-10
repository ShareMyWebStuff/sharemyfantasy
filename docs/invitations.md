# Member invitations: private drafts, sharing and responses

`/invitations` is the signed-in member's management area. A saved draft stays private until its owner reviews the sharing preview and explicitly confirms **Share invitation**. All drafts created before this feature remain private.

| Route | Purpose |
| --- | --- |
| `/dashboard` | Continue the latest private draft; links to browsing and My responses. |
| `/invitations` | Own drafts, responses to own shared invitations, and My responses. |
| `/invitations/new` | Create a private draft. |
| `/invitations/[id]` | Edit an owned private draft. |
| `/invitations/[id]/share` | Review the saved snapshot and confirm sharing. |
| `/invitations/[id]/withdraw` | Confirm withdrawal of the current shared version. |
| `/invitations/[id]/delete` | Confirm draft deletion and closure of any shared version. |
| `/browse/invitations` | Active invitations, newest first, for eligible members. |
| `/browse/invitations/[id]` | Read a shared snapshot and express interest or see one's own response. |

## Sharing and decisions

Private drafts may contain just a title or just a description. Sharing requires both, within the existing 120-character title and 3,000-character description limits. The preview uses the **saved draft** and shows the audience **Eligible members of ShareMyFantasy**. A changed draft requires another preview and confirmation. Sharing copies a snapshot; later private edits do not change it. There is at most one active shared version per draft, including simultaneous submissions and retries.

Another eligible member can choose **I'm interested**, which records one **Pending** response. The owner sees the responder's public username, response date and status in My invitations, and can accept or decline each pending response. Decisions are final for that publication. A duplicate or stale request cannot add another response, reverse a decision or resubmit a declined response. Acceptance records mutual interest and allows both participants to [open a private conversation](messages.md). It does not send email, grant photo access or disclose contact details.

**My responses** shows only the signed-in member's responses and current decisions after refresh or a later sign-in. Other members cannot see participants or decisions. Browsing exposes only the shared title, description, public username and sharing date. Existing private profile text, photos, login names, email addresses, business identity and age-check details are excluded.

Withdrawal closes new responses and decisions, removes the invitation from browsing and makes its old member-view link unavailable. The private draft survives. Withdrawn shared text is cleared; a participant's status entry may remain as **Invitation withdrawn**, without the withdrawn title, description or link. Sharing again requires a fresh confirmation and creates a new publication with no inherited responses. Replaying the old share or withdrawal request cannot reopen or withdraw a replacement publication. Deleting a draft closes its active publication in the same transaction.

Every member page and action calls `requireEligibleMember()`. The session determines the author, responder and owner. Repository queries enforce ownership, current publication state and existing suspension rules; business/Admin roles add no permission. There is no blocking feature in this release. Member invitation content is rendered as plain text, with fixed page metadata and no shared content cache or private-content logging.

## Migration and local setup

The additive `20261209230000_member_invitation_sharing` migration adds `PublishedMemberInvitation`, `InvitationInterest` and a private draft publication-revision counter. PostgreSQL enforces one active publication per draft and one response per member per publication. The existing Better Auth `Invitation` model continues to handle business organisation invitations separately. No existing draft is published automatically.

With Docker Desktop running and the existing root `.env` configured, use Windows PowerShell from the repository root:

```powershell
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

No new environment variables are required. Use the existing sign-in and UK Sandbox onboarding setup documented in the README. The automated checks use simulated provider responses only in an isolated test environment; they do not verify a real hosted Didit return or approval.

## Alice and Ben walkthrough

Use **two separate browser profiles**, or Edge and Chrome, so Alice and Ben have separate sessions. Sign in with two test accounts, choose distinct public usernames and complete the existing onboarding. Use sample-only Sandbox data.

1. As Alice, create a title-only draft and save it. Leave, sign out and sign back in. Choose **Continue editing** from the dashboard, add a description and save. Ben's dashboard and private invitation list must stay separate. Ben cannot open Alice's private editor or delete URL.
2. Alice chooses **Share invitation**, reviews the saved preview and audience, ticks the confirmation and shares. Ben opens **Browse invitations** from his dashboard or My invitations, finds Alice's invitation and chooses **I'm interested**. Ben sees **Interest sent** and **Pending**.
3. Alice opens **My invitations**, finds Ben's response and chooses **Accept**. Ben refreshes My responses, or signs out and back in, and sees **Accepted**. Change Alice's private draft and save: Ben must still see the original shared snapshot.
4. Repeat with a second complete invitation, choosing **Decline** as Alice. Ben sees **Declined** and cannot send another response to that publication.
5. Repeat with a third invitation and leave Ben's response pending. Alice chooses **Withdraw invitation** and confirms. Ben's old detail link stops opening the content; My responses says **Invitation withdrawn**. The private draft remains editable by Alice.
6. Alice shares that third draft again after reviewing a fresh preview. It is a new publication without the old response. Ben can respond once to the new publication. Cancel then confirm draft deletion: cancellation preserves it; confirmed deletion also closes the shared version.

Private drafts still support description-only content and reject both fields blank. Check the title/description limits, keyboard focus and a phone-sized window. A save, delete, share, response or decision after eligibility expires must redirect to onboarding and leave its stored data untouched.

## Verification

```powershell
npm test
npm run test:integration
node scripts/check-invitation-sharing-migration.mjs
npm run typecheck
npm run lint
npm run build
```

The integration runner creates a disposable PostgreSQL database, applies committed migrations, checks status/schema drift and runs the integration tests. The populated upgrade check verifies preservation of existing records and that earlier drafts remain private. Neither command migrates or resets the working database.

SMF-002 was verified first on clean baseline `b8072c9`: all 122 existing unit tests and 72 PostgreSQL checks passed before adding tests. The current two-account browser run passed sign-out/sign-in/resume, list/dashboard refresh, private URL and Server Action isolation, incomplete/blank/boundary content, deletion cancellation/final-draft empty state, and both post-open eligibility-expiry save/delete cases. No defect was found and no SMF-002 production fix was needed. That run used real Better Auth sessions with isolated test email delivery and a simulated Didit provider, not live identity media.

SMF-003 verification passed **124 unit tests and 84 PostgreSQL checks**, fresh migration deployment/status/schema drift, the populated sharing-migration preservation check, typecheck, lint and the production build. PostgreSQL coverage includes concurrent sharing/interest/decisions, withdrawal races, deletion/cascades, suspension rules, malformed inputs and unchanged private snapshots. Existing business, auth, profile, photo and private-draft suites also passed.

The two-account browser run passed Accept on the first invitation, Decline on the second and withdrawal while Pending on the third, plus a later sign-out/sign-in that retained both decisions. It also passed explicit sharing, private edits after sharing, duplicate/self/foreign action attempts, conflicting decisions, withdrawal races, stale preview/withdrawal replays, re-sharing without inherited responses, active-draft deletion and private-content exclusion. Interest, decision, share and withdrawal actions were each denied after eligibility expired while their page was already open, without changing stored data. New routes rejected guests, missing usernames, missing passes and non-GB connections. The 320px browse layout had no horizontal overflow; keyboard and desktop-browser controls were exercised.

All browser/provider results above use isolated simulated Sandbox responses and disposable databases. Real hosted Didit return/approval and deployed email delivery were not verified here. The working database and root `.env` were unchanged; apply the new migration locally or through the normal deployment step before using these routes.
