# Discover people

Eligible members can open `/discover` from the shared member navbar without listing themselves. `/profile/edit` has a separate **Appear in Discover** choice, off by default for new and existing accounts. Its explanation is: “Eligible members can find your username in Discover. You choose which profile details they can search by.”

When a populated supported detail is shared on the member profile, the editor offers **Let members find me by this**. Profile visibility and search permission are separate. Sharing a detail alone never makes it affect filtering or ranking. An interest, its role, experience and guidance choice have one search permission so all selected attributes match the same interest record.

Making a detail private, clearing it or removing an interest revokes its search permission. Turning off Appear in Discover removes the member from subsequent requests and clears every search permission. Re-enabling listing does not restore those revoked permissions. Unrelated profile edits retain the member's saved choices.

## Routes and matching

| Route | Behaviour |
| --- | --- |
| `/discover` | Protected search page, filters, active criteria, permitted-photo result cards and pagination. |
| `POST /api/discover` | Fresh, authenticated, same-origin search with criteria and page in a bounded JSON request body. |
| `/profile/edit` | Listing consent and separate supported-field/interest search permissions. |
| `/profile` | Own saved listing status, details and permissions. |
| `/profile/preview` | Existing shared-text preview; search consent does not widen its contents. |
| `/members/[id]` | Existing eligible-member profile viewer; discovery does not change its visibility rules. |
| `/browse/invitations` | Separate working invitation journey, also linked from Discover. |

Filters reuse the existing catalogue identifiers for gender, identity descriptors, sexual orientation, What I'm here for and How I like to start. Multiple criteria are combined; **Must match** criteria must all match. **Nice to have** criteria each contribute one opted-in match to ordering. A missing search permission contributes no match even when the value is visible on the member profile. Stable ties use the normalized username and member ID. Pagination returns 12 identities at a time with Previous/Next controls, without total counts or match scores.

Ethnicity, eye colour and the optional penis-girth descriptor use trimmed, case-insensitive **exact wording** matching. Original profile wording is preserved. Fixed-choice filters match selected catalogue choices rather than searching a self-description. No biography, invitation, message, photo or inferred category participates.

Social meetups and Role play have no role filter. BDSM supports Dominant, Submissive or Switch; Watersports supports Giving, Receiving or Both. Selecting Giving matches Giving or Both, and Receiving matches Receiving or Both. Enjoy it matches only Enjoy it, excluding Curious about it and unspecified experience. Guidance is an independent optional criterion on that same selected interest. Guidance on Social meetups cannot satisfy a Watersports guidance filter.

The **Find an interest** suggestions use only the fixed catalogue and its aliases. For example, `pee play` and `golden showers` suggest Watersports. Suggestions never query members or their written content. Girth, BDSM and Watersports filters are grouped in the initially collapsed Intimate filters section.

## Privacy and access

The search page and every API request call `requireEligibleMember()`. PostgreSQL excludes the viewer, unlisted or inactive/suspended accounts, and blocks in either direction before filtering, ranking and pagination. Candidates must have an approved, unexpired UK age proof for the same current workflow/policy as the freshly eligible viewer. No proof data is returned. Admin and Venue Partner roles have no discovery bypass.

Every field predicate requires both profile sharing and that field's search permission. Every interest predicate requires both sharing and discovery permission. Search responses contain only member IDs, usernames, an independently permitted protected main-photo URL or null, and pagination controls. Intimate values and other optional details are absent from result cards and response data. View profile opens the existing filtered member viewer.

Search selections stay in component memory and POST bodies. They are absent from URLs, stored search history, browser storage, analytics and application logs. Search responses and failures explicitly forbid browser and shared caching. No profile preferences are written by searching. A refresh or subsequent page runs the full current consent, age and block checks again. **Refresh results** repeats the current search; reloading the browser starts a fresh unfiltered search without restoring private criteria.

Discover creates no photo grants or conversations. A selected-member main photo appears only to its authorised viewers; other members see initials. Existing protected photo delivery still checks current eligibility and blocks. Private messaging still requires an accepted invitation response.

## Migration and local PowerShell walkthrough

The new additive `20261210020000_member_discovery` migration leaves the applied SMF-005 migration unchanged. It adds `MemberProfile.discoverable=false`, so a previously shared profile stays unlisted while its existing profile link continues to work. It reuses `discoveryFields` and `ProfileInterest.discovery`, replaces the discovery-disabled checks with shared/searchable constraints, and revokes search permissions when listing is turned off. Existing profile values, invitations, conversations and photo grants are preserved. There are no new environment variables.

With the existing local database and Sandbox environment configured:

```powershell
Set-Location D:\projects\railway\sharemyfantasy
npm run db:up
npm run db:deploy
npm run db:generate
npm run dev
```

1. Use separate browser profiles, or Edge and Chrome, for Alice and Ben. Complete the existing username and UK Sandbox onboarding for each. Ben can use Discover while his own Appear in Discover stays off. Alice's existing shared profile link should still work before she opts in.
2. As Alice, open Edit profile and enable Appear in Discover. Share Social meetups, choose Enjoy it and Happy to guide someone new, then enable Let members find me by this for that interest. Share How I like to start with Meet for a coffee or drink and separately enable its search permission. Save.
3. As Ben, open Discover. Select Social meetups, Enjoy it and Happy to guide someone new; choose Meet for a coffee or drink. Search people. View Alice's profile from her card. No conversation is created by discovering or viewing her.
4. Alice can add Man, Trans, Black, blue and thick as synthetic optional test details, share each and separately allow each for search. Ben combines those five filters with Must match. Keep intimate details synthetic. Remove just the eye-colour search permission while keeping it visible on Alice's profile: Ben's refreshed required search excludes Alice. Making that criterion Nice to have must not rank her using the excluded value.
5. As Alice, add Watersports/Giving/Enjoy it and allow that interest for search. Ben types pee play in Find an interest, chooses Add Watersports, and filters the other member's role and experience. Enjoy it must exclude Curious; Social meetups guidance must not satisfy Watersports guidance.
6. Repeat Refresh results after Alice makes a field private, turns off Discover or blocks Ben using the existing accepted-invitation messaging journey. Inspect the POST response as well as the screen: Alice must be absent when no longer eligible for that search. Re-enable listing and confirm revoked permissions remain off.
7. Share a main photo only with Ben using Manage photos. Ben sees it on Alice's result; an unrelated eligible Charlie sees initials. Test Next/Previous pages, a no-match search and Remove on an active filter, keyboard use, and the four visible navbar links at 320px.

## Checks

```powershell
npm test
npm run test:integration
node scripts/check-discovery-migration.mjs
npm run typecheck
npm run lint
npm run build
```

Integration and migration checks use owned disposable PostgreSQL databases, not the working database. Browser checks use separate sessions, synthetic profiles/photos and mocked Didit responses. They do not verify hosted provider delivery or public Railway configuration.

Verified for SMF-006: **145 unit tests and 124 PostgreSQL integration tests passed**, together with fresh migration deployment/status/schema drift, the populated migration-preservation check, TypeScript, ESLint and the production build. The build used a non-connectable placeholder database. The working database and root `.env` were not changed.

The separate-session browser journey passed pre-migration shared-profile preservation and unlisted defaults; consent saving, Cancel and validation-value preservation; combined required filters and non-searchable preferred-value isolation; catalogue aliases and same-interest role/experience/guidance matching; Ben-only photo decoding and another viewer's initials; stable pagination; private/clear/remove/off revocation and re-enable without restored consent; blocks, expired access and stale-result removal; and request-body-only criteria with no history/storage/log leaks. Fresh guest, missing-username, no-age-pass and non-GB page/API requests were denied. Keyboard and 320px filter/navigation layout checks, plus the unfiltered first-use empty state, also passed. Fixtures used real local authentication sessions and mocked Didit approvals, not the live hosted provider.
