# Profile details, interests and visibility

My profile stays at `/profile`; the editor is `/profile/edit`. Every optional detail starts as **Only me**. Beside a detail, choose **Show on my member profile** to disclose it to eligible members who can reach the profile. Saving applies both the value and its visibility. Empty fields and sections are omitted, and clearing a saved value also clears its sharing permission.

The basic introduction remains easy to edit. Native expandable sections hold optional identity/appearance, intimate details, and interests/roles. The intimate section starts collapsed. Nothing is inferred from preferences, photos, conversations, invitations or age checks. The fields describe the member; partner preferences and search are separate future work.

| Route | Purpose |
| --- | --- |
| `/profile` | Own saved details with their visibility labels, photo management and sign-out. |
| `/profile/edit` | Edit existing and additional optional details, interests and visibility. |
| `/profile/preview` | Preview only the saved text and interests chosen for sharing. |
| `/members/[id]` | Eligible-member viewer using the stable member identifier. |
| `/browse/invitations` and its detail pages | View profile link beside an accessible author's username. |

## Optional details and interests

The existing About me, General area, Pronouns, What I'm here for and How I like to start fields retain their values and limits. About me describes the member rather than acting as partner preferences. General area stays manually entered; age-check location never fills it.

Gender, identity descriptors and sexual orientation support multiple choices and an optional self-description. The choices and self-description form one detail with one visibility setting. Ethnicity, eye colour and height are self-described plain text. Optional anatomy, physical characteristics and a penis-girth descriptor are independent of gender; every member can leave them blank or choose their visibility separately. There is no completion score or required intimate disclosure.

The initial catalogue uses stable identifiers and labels:

| Interest | Optional role |
| --- | --- |
| Social meetups (`social_meetups`) | No role selector. |
| Role play (`role_play`) | No role selector in this catalogue. |
| BDSM (`bdsm`) | Dominant, Submissive, Switch. |
| Watersports (`watersports`) | Giving, Receiving, Both. |

For each selected interest, experience may be **Curious about it**, **Enjoy it**, or left unspecified. **Happy to guide someone new** is a separate optional choice, never enabled automatically by Enjoy it. The interest, role, experience and guidance choice are disclosed together; a private interest cannot leak a role such as Giving on its own. Removing and later reselecting an interest starts it private again.

Discovery is separate from visibility and starts off. SMF-006 adds an explicit Appear in Discover choice and Let members find me by this controls for supported shared details and interests. Displaying a detail does not give permission to search by it. See [Discover people](discovery.md) for consent, matching and revocation; partner filters and a matching algorithm remain separate work.

## Viewer privacy and photos

**Preview shared details** uses the same filtered text/interest projection as another member, including when the owner opens it. It does not add an owner exception for Only me values. Photos may differ by viewer: the owner can see their own main photo, Ben may have a selected-photo grant, and Charlie may see initials.

Shared profile text never changes a photo's audience or grants. Existing protected photo delivery decides whether the current viewer can see the main photo. Blocks now deny profile access and protected photo bytes in either direction, including a previously saved profile, image, thumbnail or avatar URL. The owner retains access to their own photo management. Existing grants are not silently rewritten by profile editing or a block.

Every member page and save action uses `requireEligibleMember()`. Viewer queries require active, verified, non-suspended accounts on both sides and reject blocks in either direction. Admin and Venue Partner roles receive the same member-facing visibility as other eligible viewers. Missing, blocked and unavailable profiles have the same outward unavailable result.

The existing narrow public identity selector remains exactly `id` and `username`. Invitation and inbox summaries gain no optional profile fields. A dedicated viewer query filters private and empty values inside PostgreSQL, returning only sparse shared fields and whole shared interests. The owner/editor projection is separate. Private values are excluded from viewer HTML, RSC/client props, metadata, URLs, logs and shared caches. Development action-argument logging remains disabled.

Viewing a profile does not start a conversation or grant messaging permission. Messaging still requires a qualifying accepted invitation response and respects existing blocks. Photo access is likewise independent.

## Migration and Windows PowerShell walkthrough

The additive `20261210010000_profile_disclosures` migration preserves all existing profile values and other records. It adds empty `sharedFields` and `discoveryFields` arrays to `MemberProfile`, plus `ProfileDetail` and `ProfileInterest` tables. Earlier optional values therefore remain Only me, and new tables start empty. Constraints allow only known field/interest identifiers and contextual roles and keep discovery disabled.

The later `20261210020000_member_discovery` migration keeps that migration intact, adds listing consent defaulting to false and replaces the disabled checks with explicit sharing/search permission constraints. Existing shared profiles remain absent from Discover until their owners opt in.

With Docker Desktop and the existing root `.env` configured, run from the repository root:

```powershell
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

No new environment variables are required. For photo checks, use the existing [private photo storage setup](photos.md).

1. Open two separate browser profiles, or Edge and Chrome, for Alice and Ben. Complete the existing sign-in, username and UK Sandbox onboarding with supported test data. Existing Alice details should still be editable and labelled Only me after upgrading.
2. As Alice, open Edit profile, expand Interests and roles, select Social meetups and Happy to guide someone new, and choose Show on my member profile for that interest. Select another interest but leave it Only me. Save, then open Preview shared details: it should show Social meetups and guidance, with no private interest or private introduction.
3. Publish a complete invitation as Alice. Ben follows View profile beside its author. He should see the same shared text/interests, without gaining a conversation merely by viewing the profile.
4. Alice adds Watersports with role Giving and leaves it Only me. Save and refresh Ben's profile URL: neither the interest nor role should appear. Explicitly share it, save and refresh that same URL to see both. Make it private again; Ben's next request must no longer return either.
5. Share a main photo only with Ben using Manage photos. Ben sees it; an unrelated eligible Charlie sees initials. Changing text visibility must not broaden the photo audience.
6. Use the existing accepted-invitation messaging journey to open a thread, then confirm Block member from either participant. The other person's saved profile link and old protected photo URLs must stop working. Message history retains its existing readable/reportable treatment. There is no new unblock control in this ticket.
7. Try optional self-descriptions, Cancel, value clearing and visibility changes. Save nothing in Intimate details if unwanted. A signed-out, ineligible or suspended viewer cannot open the profile; Ben's attempt to post Alice's member ID in an edit must not change Alice's stored details.

## Checks

```powershell
npm test
npm run test:integration
node scripts/check-profile-disclosures-migration.mjs
npm run typecheck
npm run lint
npm run build
```

The integration and populated migration checks use owned disposable PostgreSQL databases. Browser checks use isolated simulated provider responses and synthetic photo fixtures; they do not verify real hosted Didit return/approval. The checks do not reset or migrate the working database.

Verified for SMF-005: **134 unit tests and 114 PostgreSQL integration tests passed**, together with fresh migration deployment/status/schema drift, the populated legacy-data preservation check, TypeScript, ESLint and the production build. The build used a non-connectable placeholder database. Existing parallel integration fixtures were scoped to their own members rather than counting unrelated invitations or conversations.

Browser checks passed the pre-migration private-profile upgrade, Alice/Ben invitation-to-profile journey, sparse HTML and React server responses, shared Social meetups and independent guidance, contextual Watersports/Giving sharing and revocation at the same URL, owner preview, Ben-only main photo and Charlie's initials, both-direction blocks through saved profile/photo/avatar URLs, Admin/Venue Partner visibility, forged ownership/discovery payloads, clearing and re-adding as private, error-value preservation, keyboard use and the 320px editor. Signed-out, missing-username, unverified-age, non-GB and suspended requests were denied; losing eligibility after opening the editor prevented saving. The real hosted provider journey remains a deployment check.
