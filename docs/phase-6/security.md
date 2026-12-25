# Phase 6 launch slice 1: security review

Status: done for the pilot, 2026-12-12. Scope: the database (Supabase Postgres and RLS), the mobile app, the admin web app, the public booking page, the two Edge Functions, and CI.

## 1. What we protect

| Asset | Where it lives | Who may see it |
| --- | --- | --- |
| Beauty record (allergies, sensitivities, scalp and skin notes, formulas, history) | `record_entries`, `record_entry_versions` | The client, and a provider only through an active share or a visit they hold |
| Journey photos, before and after photos | private storage buckets | The owner; a provider only with the client's OK |
| Provider licenses | private `licenses` bucket | The provider and admins |
| Studio address and arrival note | `provider_profiles` columns hidden by column grants | Only clients with an upcoming booking, through `appointment_details` |
| Messages | `messages` | The two people in the conversation |
| Account data (email, roles, push tokens) | `auth.users`, `profiles`, `user_roles`, `push_tokens` | The user; staff see a minimum for support |
| Admin powers (suspend, verify, hide reviews, settings) | `admin_*` functions | Staff with MFA, always audited |

## 2. Trust boundaries

1. **Phone or browser to the API.** Everything a client sends is untrusted. The app holds only the publishable key. All access rules live in the database (RLS plus security definer functions with `search_path = ''`).
2. **Admin web app to the API.** The admin app is a convenience. The database decides what staff can do.
3. **Edge Functions.** `notify` and `cleanup-files` run only with the `x-notify-secret` header, checked against a secret in the database. `delete-account` checks the caller's own token before it deletes anything. The service role key exists only inside the functions.
4. **CI to the hosted project.** The Supabase access token and the Expo token are GitHub secrets. Workflows never print them, and a check stops secret keys from reaching any client bundle.

## 3. Threats and what stops them

| # | Threat | Control | Proof |
| --- | --- | --- | --- |
| T1 | A user reads someone else's record by calling the API directly | RLS on every table; shares are checked in the policy | pgTAP 01, 02, 17 ("every public table has RLS") |
| T2 | A stolen staff password is used to call admin functions straight from the API, skipping the admin site's MFA step | **Fixed in this slice.** Admin and support roles only count in a session that passed MFA (`aal2`). Before this, MFA was checked only by the admin site. | pgTAP 17: an admin and support member without MFA are refused, and with MFA they pass |
| T3 | A new table ships without RLS or with no policies | Test 17 fails the build if any public table lacks RLS, or if a table with no policies is open to API roles | pgTAP 17 |
| T4 | A security definer function is hijacked through search_path | Every definer function pins `search_path` | pgTAP 17 |
| T5 | A signed-out caller runs something internal | Only an approved list of functions is open to `anon`; trigger functions can't be called directly (**tightened in this slice**) | pgTAP 17 |
| T6 | Share code guessing | Codes expire, redeem attempts are limited and logged | pgTAP 02 |
| T7 | Spam: messages, invites, reports, feedback | Per-user limits in the database | pgTAP 06, 08, 12 |
| T8 | A client fills a provider's calendar with fake requests (each pending request holds its slot) | **Fixed in this slice.** A client can have 3 waiting requests per provider and send 10 requests a day | pgTAP 17 |
| T9 | Weak passwords set through the API, skipping the app's 10-character rule | Local config now requires 10. **The hosted project still needs the same setting** (see section 6). | Config only |
| T10 | Address leaks to people who never booked | Column grants hide the address and arrival note; only `appointment_details` returns them, and only for a confirmed visit that is ahead or ended less than a day ago | pgTAP 14 and 26 |
| T11 | Photos published without consent | Before and after photos need the client's approval. Pairs stay in a private bucket and are shown through links that last 5 minutes, which can only be made while the pair is on the portfolio. Withdrawing ends that at once. (Until 2026-12-25 this row was wrong: public copies stayed.) | pgTAP 15 and 26, live `trust.spec.cjs` |
| T12 | A secret key ends up in the app or the web bundle | `scripts/check-client-secrets.mjs` runs in CI over every bundle | CI |
| T13 | A compromised third-party GitHub Action steals tokens | **Fixed in this slice.** Third-party actions are pinned to a commit, and Dependabot keeps them current | CI files |
| T14 | Workflow input injected into a shell | **Fixed in this slice.** The migrations workflow reads its input through an environment variable | Semgrep |
| T15 | Admin reads private records by default | Staff functions return counts and account data, never record contents | pgTAP 09, 11 |
| T16 | Test-only features reach real users | The testing kit is gated by `testing.enabled`. **Production must keep it off and must never run the seed.** This is checked again in slice 8. | pgTAP 12 |

## 4. Rate limit review

| Action | Limit | Where |
| --- | --- | --- |
| Sign up and sign in | 30 per 5 minutes per IP (Supabase Auth) | Auth settings |
| Create a share code | 10 a minute | `issue_share_code` |
| Redeem a share code | 10 failed guesses per 10 minutes | `redeem_share_code` |
| Send a message | 20 a minute | `send_message` |
| Report a person | 20 a day | `report_user` |
| Send invites | 100 an hour | `create_invite` |
| Booking requests | 10 a day, 3 waiting per provider (**new**) | trigger on `appointments` |
| Waitlists | 5 at a time | `join_waitlist` |
| Products | 50 a day | `add_product` |
| Feedback reports | 30 a day | `submit_feedback` |
| Analytics events | 500 a day per user | `track_event` |
| Before and after requests | 3 waiting per client | `request_before_after` |
| License submissions | 1 waiting at a time | `submit_license` |

## 5. Scanners now in CI

- **Semgrep** (free, open rules for JavaScript, TypeScript, React, Next.js, secrets and GitHub Actions). The build fails on ERROR-level findings.
- **Dependency audit** (`pnpm audit`). The build fails on high or critical advisories.
- **Dependabot** (`.github/dependabot.yml`): weekly update PRs for npm packages and GitHub Actions, with Expo packages grouped.

Results of the first full run, done locally with the same open rule set (195 files):

| Finding | Count | Decision |
| --- | --- | --- |
| Shell injection risk in the migrations workflow | 1 ERROR | Fixed |
| Third-party GitHub Actions not pinned to a commit | 9 | Fixed |
| Official `actions/*` steps use version tags | 19 | Accepted. GitHub publishes these, and Dependabot updates them |
| `html-in-template-string` in the record PDF export | 3 | False positive. Every value goes through `esc()` |
| `unsafe-add-mask` on the publishable key | 1 | Accepted. That key is public by design and comes from the Supabase API, not from user input |
| `no-stringify-keys` in `notify` | 1 | False positive. It serializes push messages, not keys |
| Labels not translated, `replaceAll` style | 82 | Not security. Translation is out of scope for the pilot |

`pnpm audit`: 0 critical, 0 high, 5 moderate. All five are in build-time or parser code pulled in by Expo (`minimatch` via `@expo/fingerprint`) and `react-native-svg` (`css-what`, only fed our own static icons). No fix exists in the current Expo SDK. Dependabot will raise them when Expo ships updates.

Open critical or high findings: **none**.

## 6. Settings Rio changes in the hosted Supabase dashboard

These can't be set from the repo for the hosted project:

1. **Authentication > Providers > Email > Minimum password length: 10** (matches the app). Free.
2. **Authentication > Multi-Factor**: keep TOTP enabled (it is on by default). Free.
3. Before public launch, on the Pro plan: turn on **leaked password protection**.

## 7. Pen test scope (for E5, before public launch)

**Goal:** confirm that one user can't reach another user's private data, and that a non-staff account, or a staff account without MFA, can't use staff powers.

**In scope**

- The Supabase REST and RPC API of a dedicated pen-test project (a copy of production's schema, with synthetic data only).
- The mobile app (iOS build from EAS, internal distribution) and its local storage.
- The admin web app and its MFA flow.
- The public booking page.
- The `delete-account`, `notify` and `cleanup-files` Edge Functions.
- Storage buckets: `portfolio` (public), `licenses`, `before-after` and journey photos (private).

**Test cases to cover at minimum**

1. Horizontal access: client A reads or changes client B's record, photos, messages, appointments or exports.
2. Provider overreach: reading a record after a share expires or is revoked; seeing an address with no upcoming booking.
3. Staff without MFA: every `admin_*` function and staff-only table.
4. Share codes: brute force, reuse, expiry.
5. Abuse: booking, message and invite spam; the limits in section 4.
6. Storage: listing, guessing or overwriting other people's files; reaching private files through public URLs.
7. Auth: password reset, session fixation, token reuse after sign-out, account deletion completeness.
8. Injection in every free-text field (notes, reviews, messages, campaign text, the PDF export).

**Out of scope:** Supabase, Expo and Apple or Google infrastructure; denial of service; social engineering.

**Rules:** synthetic data only, no production project, a 2-week window, findings rated CVSS 3.1, retest of fixes included.

**Budget note:** a focused API and mobile test from a small firm usually costs a few thousand dollars. This is a paid service and needs Rio's approval (decision E5).
