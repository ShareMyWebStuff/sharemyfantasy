# Private messages after accepted interest

An accepted invitation response gives its author and responder an **Open conversation** action. Participants come from that stored response, not a submitted username or recipient ID. Earlier accepted responses work without repeating the invitation journey. Pending, declined and withdrawn-before-acceptance responses cannot start a conversation.

There is one conversation per unordered pair of member profiles. Simultaneous opens and another accepted invitation with reversed roles reuse the same thread. No invitation text is copied into it. Once created, withdrawing or deleting the original invitation leaves the conversation and messages intact.

| Route | Purpose |
| --- | --- |
| `/messages` | Own inbox, ordered by latest activity with an ID tie-breaker. |
| `/messages/[id]` | Participant-only history, composer, Refresh and earlier messages. |
| `/messages/[id]/block` | Confirm a block of the other participant. |
| `/messages/[id]/report/[messageId]` | Report a specific received message. |
| `/admin/message-reports` | Existing platform Admins review reported evidence only. |

## Reading and sending

Either participant can send first. Messages are plain text, trimmed at the outer edges, with line breaks retained and a maximum of 2,000 characters. Whitespace-only messages are rejected. A send token identifies a logical send: retrying it returns the same stored message rather than creating another. Reusing the token with different text is rejected.

The sender sees the committed message immediately. **Refresh** checks for replies while retaining the composer text and retry token. The latest 50 messages load initially; **Load earlier messages** fetches another bounded page. A refresh returns the latest page again without discarding the draft. The current member's messages say **You**, in addition to their visual positioning. Composer state is scoped to the member and conversation; it is not stored in browser storage.

Every member page and operation calls `requireEligibleMember()`. Sends recheck the current session, eligibility, participant membership, suspension state and blocks. An expired send is denied inline so the member retains the draft; opening or refreshing a protected page still follows the normal sign-in/onboarding redirects. Unrelated members see the same unavailable result as for a missing conversation. Platform Admin and business roles do not grant access to threads.

Private message bodies and report explanations stay out of URLs, page metadata, application logs and shared caches. Development Server Function argument logging is explicitly disabled because this installed Next.js version logs action arguments by default. The client also avoids resubmitting a previous successful message as action state.

## Blocking and reports

**Block member** asks for confirmation and explains that neither participant can send, including from an already-open tab. A later acceptance cannot override the block or create another conversation to bypass it. History remains readable to eligible participants, including received messages that can still be reported. Blocking does not itself submit a report.

**Report message** is available beside received messages. Reasons are Harassment or threats, Unwanted content, Spam or scam, and Something else. The explanation is optional, plain text and limited to 500 characters. The server verifies that the reporter participates in this conversation and received that exact message. Repeated reports of the same message by the same recipient return the original report without overwriting its evidence or review state.

The existing Admin area links to **Message reports**. An authorised Admin can see the reported message, sender and reporter public usernames, reason, explanation, relevant timestamps and review status, then choose **Mark reviewed**. This view contains no thread link, conversation identifier or unrelated messages. Admin permission is checked again when marking a report reviewed.

## Migration and local PowerShell walkthrough

The additive `20261210000000_private_messaging` migration adds `Conversation`, `DirectMessage`, `MemberBlock` and `MessageReport`. PostgreSQL enforces the canonical unique participant pair, unique logical sends, unique recipient/message reports and text/status constraints. Pair and conversation locks serialize sending and blocking so no send is accepted after the block has committed. Existing invitations, responses, private drafts, profiles and photos are preserved. No new environment variables are needed.

With Docker Desktop running and the existing root `.env` configured, open Windows PowerShell in the repository root:

```powershell
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

Use two separate browser profiles, or Edge and Chrome, for Alice and Ben. Sign in at `http://localhost:3000/sign-in` and complete the existing username and UK Sandbox onboarding using supported test data.

1. Alice creates and shares a complete invitation. Ben finds it through **Browse invitations** and chooses **I'm interested**. Alice accepts in **My invitations**. Both now have **Open conversation** beside the Accepted result.
2. Open it from each profile and confirm the conversation URL is the same. Ben sends “Would you like to meet for a coffee first?” Alice chooses **Refresh** and replies. Type another draft, choose Refresh and check the text stays in the composer.
3. Return through **Messages**, then sign out and sign back in. Confirm the conversation and history remain. Withdraw or delete the originating invitation and check messaging still works.
4. Alice chooses **Report message** beside Ben's received message, selects a reason, optionally explains and submits. An existing authorised test Admin can review just that evidence at `/admin/message-reports` and mark it reviewed. Use the README's existing operator/Admin setup if needed; do not grant ordinary participants extra thread access.
5. Leave Ben's composer open with a draft. Alice confirms **Block member**. Ben's next Send must fail without clearing the typed text or adding a message. Both can refresh and read history; another acceptance must reuse this blocked thread rather than restore sending.

For isolation, sign in as an eligible Charlie in another profile. Their inbox must not list Alice and Ben's conversation, and its thread/report URLs and forged actions must not reveal or modify it. A platform Admin outside the pair has the same thread restrictions, even when authorised to review the reported evidence.

## Checks

```powershell
npm test
npm run test:integration
node scripts/check-messaging-migration.mjs
npm run typecheck
npm run lint
npm run build
```

Integration and migration-preservation checks use owned disposable PostgreSQL databases. Simulated provider responses are restricted to isolated test fixtures; those results do not establish a real hosted Didit return or approval. The automated checks do not migrate or reset the working database.

Verified for SMF-004: **130 unit tests and 98 PostgreSQL checks passed**, plus fresh migration deployment/status/schema drift, the populated messaging-upgrade preservation check, typecheck, lint and the production build. Existing authentication, invitation, dashboard, profile, photo and business tests also passed. The migration check preserved earlier accepted responses and all other existing records while starting the messaging tables empty.

Browser checks used separate Alice/Ben sessions, eligible Charlie, real Better Auth test sessions and an isolated simulated Didit provider. Across the normal journey and final safety follow-up, checks passed concurrent/reversed-role opens, pending/declined denials, both-direction sends, retries, multiline composer clearing, Refresh draft preservation, bounded earlier history, inbox ordering, sign-out/sign-in persistence, and conversation survival after invitation withdrawal/deletion. Outsider GET/action parity and a send after eligibility expired were denied without writes. The final follow-up passed received-message reporting, duplicate reports, Admin evidence-only review, ordinary-member/Admin thread isolation and Ben's actual Send from a tab left open before Alice's block. The failed send preserved his draft and added no message; blocked history remained readable. Loaded desktop/320px screens were inspected and private message/report canaries were absent from captured development logs.

Two issues found during verification were fixed: previous successful message data was being passed back as action state, which development action tracing could log; and multipart CRLF conversion made a successful multiline send fail the composer's clearing comparison. Previous results now stay local, action-argument tracing is disabled, and server/client text normalization consistently stores LF. Regression checks cover a real multipart round trip, the 2,000/2,001-character boundary and LF/CRLF retries using the same send token.

All owned browser/server processes and disposable databases were removed. The working database and root `.env` were unchanged. Real hosted Didit return/approval, deployed email delivery and Railway deployment remain unverified here.
