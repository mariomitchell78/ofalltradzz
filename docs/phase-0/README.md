# OFALLTRADZZ Phase 0 baseline

Prepared for Rio (CPO/CTO) · 11 Dec 2026 · Shared doc: https://claude.ai/artifact/F1HrbtGBtRYWU9izZQo2Kn

Recommendation: approve the proposed stack with one shared role-based mobile app, build Phases 1 and 2 first, and gate payments and subscriptions on a 10 to 20 provider pilot in one city. Phase 0 is documentation only; no application code has been written.

## Decisions needed from you

| # | Decision | Recommendation | Section |
| --- | --- | --- | --- |
| D1 | Approve this baseline and start Phase 1 | Approve | 17 |
| D2 | Send the master logo file to confirm brand colors | Needed before tokens are frozen | 2 |
| D3 | Approve derived light-mode teal #117D66 | Approve | 2 |
| D4 | One role-based mobile app for clients and providers | Approve | 5 |
| D5 | Separate admin app on its own domain | Approve | 5 |
| D6 | Pilot before payments: MVP without money handling | Approve | 11 |
| D7 | Pilot city and categories (Las Vegas; hair, locs, barbering?) | Confirm | 11 |
| D8 | Stripe "handles pricing" model, providers pay processing | Approve provisionally; confirm with Stripe in Phase 3 | 5, 12 |
| D9 | Sell Provider Pro on web, not in-app | Approve | 5 |
| D10 | Move prototype to `prototype/` (changes Pages path) | Approve in Phase 1 | 6 |
| D11 | Paid services for Phase 1: Supabase Pro, Vercel Pro (about $100 per month) | Approve when Phase 1 starts | 12 |
| D12 | Real team cost and starting cash for the financial model | Provide | 13 |
| D13 | Engage privacy counsel before the pilot | Approve | 16 |

## Status

- **Completed:** prototype and repository audit; palette extracted from prototype CSS; stack pricing and docs checked on 11 Dec 2026; deliverables 1 to 17; financial model workbook.
- **In progress:** committing this baseline to `docs/phase-0/` on a branch with a pull request.
- **Planned:** Phase 1, after your approval.
- **Blocked:** final brand tokens, until the logo master file arrives.
- **Needs your decision:** D1 to D13 above.

## 1. Executive product assessment

OFALLTRADZZ has a real, defensible wedge: a client-owned beauty record that a provider reads at the chair. The prototype already tells that story well. The risk is not the idea; it is building a full marketplace, payments stack and studio suite before proving that clients keep a record and providers open it.

**What is strong**

- Clear positioning, "The beauty record that follows you", shown concretely: sensitivities surface before the service (Share, ProClient, Formula screens).
- Consent is designed in, not bolted on: QR share with section toggles and duration, privacy center with access log, verified-visit reviews.
- Between-appointment value exists: the hair journey (guided photos, timeline, compare) gives clients a reason to open the app when they are not booking.
- Provider value is concrete: rebooking prompts, no-show deposits and "4 clients are due to rebook" map to revenue a provider can feel.

**What I would challenge**

1. **Two-sided cold start.** A record is only valuable when a provider reads it, and providers only adopt if their clients arrive with records. Recommendation: lead with providers (they bring clients via import and "claim your record" invites) and treat the client app as the retention layer. "Bring your stylist" is the client-led counterpart.
2. **Booking is a crowded market.** GlossGenius, Booksy, Vagaro, Square Appointments and Fresha already sell booking from about $20 to $50 per month ([GlossGenius comparison](https://glossgenius.com/blog/how-much-does-salon-booking-software-cost)). OFALLTRADZZ should not try to win on calendar features in year one. It should win on the record, and import from where providers already book.
3. **Provider Pro at $29.99 is priced against incumbents that bundle payments and marketing.** It is plausible only if Pro shows measurable revenue (rebooking, no-show recovery). Validate before building (section 14).
4. **Health-adjacent data.** Sensitivities and allergies are probably not HIPAA-covered for beauty providers, but state laws such as Washington's My Health My Data Act may apply. Counsel review is a launch gate.
5. **Scope.** Seven platforms is too many for an MVP. Recommended MVP: one Expo app (client and provider roles), one Next.js web app (marketing, public booking pages, provider dashboard-lite) and a minimal admin. Studio, family, AI notes and community wait for Phase 7.

**Recommendation in one line:** build Phases 1 and 2 (foundation, the record and QR sharing) first, run a closed pilot with 10 to 20 providers in one city, and build payments and subscriptions on evidence.

**Scale of effort.** Phases 1 to 6 are estimated at roughly 9 to 12 months for 2 to 3 engineers plus part-time design (section 10). All estimates are planning-grade and unvalidated.

## 2. Existing design and functionality audit

The prototype is a single static file (`index.html`, 785 lines, about 210 KB) on GitHub Pages, from one commit (`cd2ceb1`). It holds 30 phone-sized screens (390 × 844) drawn by a small custom template runtime, with no backend, auth, persistence or images. It is a design artifact, not a code base to extend.

### Screens by section

| Section | Screens |
| --- | --- |
| Client app (7) | Onboarding services, Client home, Beauty record (Hair), QR check-in, Discover, Provider profile, Book a visit |
| Provider app (3) | Provider Today, Client at the chair, Inbox (listed as provider, but shows the client side) |
| Hair journey (4) | Guided photo, Save entry, Timeline, Compare and share |
| Launch essentials (5) | License verification, Checkout and tip, Visit reminder, Privacy center, Verified review |
| Growth (4) | Bring your stylist, Import clients, Referral credits, Portfolio (Instagram import) |
| Revenue and retention (4) | Provider Pro plan, Studio dashboard, Products and formulas, Before and after share |
| Coming later (3) | AI voice note, Salon team, Family profiles |

### Brand colors (exact values from the prototype)

The repository contains **no logo file**. The logo is the text "OT" in a teal-tinted rounded square, so exact colors could be extracted only from the prototype CSS, not from a master logo. **Decision needed:** send the master logo (SVG or AI) so the palette can be confirmed against it.

| Proposed token | Hex | Use in prototype | Uses |
| --- | --- | --- | --- |
| brand.teal | #44E5C2 | Accent, CTAs, links, active states | 156 |
| brand.onTeal | #06231C | Text on teal buttons (10.46:1) | 37 |
| bg.page | #06080D | Page background | 1 |
| bg.screen | #0A0D14 | App screen background | 37 |
| surface.1 | #0E131D | Panel | 1 |
| surface.2 | #121826 | Cards | 83 |
| surface.3 | #141A27, #1A2233 | Raised cards, chips | 52 |
| border.1 | #1E2636 | Hairlines | 39 |
| border.2 | #252D3D | Card borders, dividers | 120 |
| border.3 | #343E52 | Strong borders | 22 |
| text.primary | #F4F5F7 | Body and headings (17.8:1) | 106 |
| text.secondary | #A3ACC0 | Secondary text (8.5:1) | 217 |
| text.tertiary | #8D97AD | Placeholders, captions (6.6:1) | 40 |
| accent.blue | #7B9BFF, #C5D2FF | Info chips, secondary accent | 29 |
| accent.amber | #F5B54A, #F8C870 | Warnings, sensitivity flags | 20 |
| status.error | #FF8A8A | Errors | 1 |

Fonts: **Manrope** (400 to 700, body) and **Space Grotesk** (500 to 700, display), both open source. Contrast ratios are computed against #0A0D14.

**Light mode.** Teal #44E5C2 on white is 1.59:1, unusable for text. A same-hue darker teal, #117D66 (hue 167°, 5.06:1 on white), passes WCAG AA. It is a derived color and needs your approval.

### Functional and UX findings

| # | Finding | Severity |
| --- | --- | --- |
| A1 | Client bottom nav is inconsistent: Home and Discover show Home, Discover, Visits, Inbox, Community; Journey shows Home, Journey, Discover, Visits, Inbox. The brief requires Home, Discover, My Beauty, Visits, Inbox. Most other client screens have no nav. | High |
| A2 | Missing for an MVP: sign-up, sign-in, email verification, recovery, role selection, Visits list, provider calendar, client list, services and availability setup, settings, notification preferences, provider-side QR scan, studio employee view, admin. | High |
| A3 | No photography; every image is a "Photo" placeholder. | High |
| A4 | 16 text elements at 9 to 10 px and 54 at 11 px; below a 12 px floor and not Dynamic Type ready. | Medium |
| A5 | Copy makes promises that need policy or validation: "Verified providers ... show up first in search", "We check your license with your state board", the "Licensed" badge, "Face is blurred unless he says otherwise". | High |
| A6 | Integrations that may not be feasible: Booksy and Vagaro import (no public API confirmed; Square has one), and Instagram import, which now works only for professional accounts because Basic Display ended on 4 Dec 2024 ([Meta](https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api)). | Medium |
| A7 | Placeholders that are business decisions: \[PLATFORM FEE\], \[CREDIT AMOUNT\], \[$ BALANCE\], \[RENT\], \[SPLIT\], \[STUDIO ADDRESS\]. | Medium |
| A8 | Reminders promise "push and text": SMS adds per-message cost, A2P 10DLC registration and TCPA consent. | Medium |
| A9 | Good base: 58 aria-labels across 84 buttons. No images yet, so no alt text. | Low |
| A10 | The custom DOMParser runtime cannot be ported to React Native. Reuse the design, not the code. | Info |

### Reusable assets

- Information architecture, flows and copy for all 30 screens, as the UX spec for Phases 2 to 5.
- The palette and font pairing above, as the seed of the design tokens.
- Component patterns: pill chips, record stat tiles, appointment card, sensitivity banner, access-log row, toggle rows, duration picker, deposit summary.
- Sample data (Nafeeza, Krit, Nami, the retwist scenario) as seed data and test fixtures.
- The overview and player page, kept on GitHub Pages as the living design reference.

## 3. Screen-by-screen design improvements

The concept stays; the changes are about hierarchy, consistency, accessibility and honesty of claims. Every screen gets the same five system fixes, then the specific changes below.

**System fixes applied to all screens**

1. One client tab bar (Home, Discover, My Beauty, Visits, Inbox) and one provider tab bar (Today, Clients, Calendar, Inbox, Studio), present on every top-level screen; Community moves to a My Beauty entry point until validated.
2. Type scale with a 12 px floor (13 px for any readable content), built on Dynamic Type and font scaling up to 200%.
3. Tokens only: no raw hex in components; dark is the default theme, light mode uses the derived teal #117D66 for text and focus.
4. Real, consented, diverse photography (texture, skin tone, gender, specialty) replacing every "Photo" placeholder, plus illustrated empty states for new users.
5. Every screen designed in four states: loading (skeletons), empty, error (with retry) and offline.

| # | Screen | Keep | Change |
| --- | --- | --- | --- |
| 1 | Onboarding services | Multi-select with hints | Add role choice first (client or provider); make it step 1 of 3 with skip; allow value before the full profile. |
| 2 | Client home | Record completion, next visit, latest note | Cap at 4 modules above the fold; add QR check-in as the primary action only on visit day; move "Add photo" into a single quick-action row; personalized reminder card. |
| 3 | Beauty record (Hair) | Stat tiles, sensitivities, visit history | Rename tab to My Beauty; show provenance chips ("You" vs "Verified provider"); edit history link; category switcher scales to 8 categories with a "+" for unused ones. |
| 4 | QR check-in | Section toggles, duration choices, 5-minute refresh | Add duration options exactly as specced (this visit, 30 days, until revoked); show a live countdown; explicit "Photos" toggle; confirm after the provider scans, with their name. |
| 5 | Discover | Filters, "fit" explanation | Make "why this match" expandable with the rule list; verification chip only from real records; map toggle; empty state for cities with no providers. |
| 6 | Provider profile | Specialties, services, quoted review | Portfolio carousel with real photos; cancellation policy shown before booking; separate "Verified" (checked) from "Self-reported" (years, specialties). |
| 7 | Book a visit | Record-sharing consent inline, deposit split | Show the fee breakdown (service, deposit, platform fee if any, processing) before pay; add-ons step; waitlist when no slots. |
| 8 | Provider Today | Booked, open hours, expected revenue, rebook prompt | Label revenue "expected"; sensitivity flag only when the client has shared it; no-show risk indicator from history. |
| 9 | Client at the chair | Sensitivities first, structured tags | Show grant scope and expiry banner; "not shared" states are explicit; complete-visit flow ends in rebook. |
| 10 | Inbox | Booking card in thread | Move to both apps with role-specific headers; report and block in the thread menu; attachment privacy note. |
| 11 | Guided photo | Four angles with tips | Add ghost overlay of the last photo for alignment; on-device only until saved. |
| 12 | Save entry | Feelings tags, privacy note | Measurement labelled "self-measured"; products picker from the shared catalog. |
| 13 | Journey timeline | Stats and streak | Rename "Photo streak" to avoid pressure mechanics, or make streaks optional; growth chart from self-measurements, labelled as such. |
| 14 | Compare and share | Side-by-side, watermark | Default to private; sharing asks per image; face-blur option only when built. |
| 15 | License verification | Stepper, optional insurance | Replace "We check your license with your state board" with "We review your license" until automation exists; show jurisdiction; statuses pending, verified, expired, rejected. |
| 16 | Checkout and tip | Tip presets, deposit credit | Show processing fee disclosure; Apple Pay and Google Pay. |
| 17 | Visit reminder | Confirm, reschedule, cancel | Push first; SMS only with opt-in consent; show cancellation cut-off from the provider's policy. |
| 18 | Privacy center | Access log, alerts, export, delete | Add per-provider grant list with revoke; export as JSON and PDF; deletion with a 30-day grace (counsel to confirm). |
| 19 | Verified review | Only finished visits review | Add provider reply and report flows; moderation states. |
| 20 | Bring your stylist | Prefilled invite | Explicit consent for contacts access; credit amount configured server-side. |
| 21 | Import clients | Review before sending | CSV and Square first; Booksy and Vagaro only after API confirmation; imported records are "provider-entered" until the client claims them. |
| 22 | Referral credits | Code and channels | Credits configurable; show terms; fraud limits. |
| 23 | Portfolio import | Auto-tagging | Instagram professional accounts only; manual upload as the default path. |
| 24 | Provider Pro plan | Monthly and annual toggle | Prices from configuration; trial terms; show measurable benefits, not adjectives. |
| 25 | Studio dashboard | Rebook rate, no-shows, campaign | Move to web dashboard for depth; mobile shows a summary. |
| 26 | Products and formulas | Fragrance warning, reuse formula | Warnings come only from shared sensitivities; product catalog moderation. |
| 27 | Before and after | Client approval | Approval recorded per image and revocable; posting removes on revoke where possible. |
| 28 | AI voice note | Structured output | Phase 7; requires an approved AI vendor and consent to record. |
| 29 | Salon team | Booth rent and commission models | Phase 7; payouts splits need Stripe review. |
| 30 | Family profiles | Guardian-managed | Phase 7; minors' data needs counsel (COPPA under 13). |

## 4. Product requirements document

The product succeeds when a client's record is opened by a provider at a real visit and the client comes back between visits. Requirements are numbered so backlog items, tests and acceptance criteria can trace to them; priority is P0 (MVP), P1 (post-pilot) or P2 (expansion).

### Goals and success measures

| Goal | Measure | Pilot target (hypothesis) |
| --- | --- | --- |
| Clients keep a living record | Clients with 2+ record sections filled within 7 days | 40% |
| Providers use the record at the chair | Visits where a share grant was opened | 50% of visits booked through the app |
| Value between visits | Clients active in a week with no visit | 25% weekly |
| Provider retention and revenue | Rebooking rate of pilot providers vs their baseline | +10 points |
| Fewer no-shows | No-show rate with deposits vs baseline | -30% |

### Personas

- **Client:** wants to stop re-explaining hair history and sensitivities; values privacy and progress.
- **Independent provider:** loctician, barber, nail tech, esthetician; wants a full chair, fewer no-shows, better notes.
- **Studio owner:** manages 2 to 10 chairs; wants schedules, permissions and studio-level numbers.
- **Studio employee:** sees only assigned clients and duties.
- **Administrator:** OFALLTRADZZ staff running verification, support, disputes and configuration.

### Functional requirements

| ID | Area | Requirement | Pri |
| --- | --- | --- | --- |
| AUTH-1 | Auth | Email and password sign-up with verification; Apple and Google sign-in; recovery; session management with refresh rotation | P0 |
| AUTH-2 | Auth | Role selection (client, provider); a person can hold both roles on one account | P0 |
| AUTH-3 | Auth | MFA for providers with payouts and mandatory MFA for admins | P0 |
| REC-1 | Record | 8 categories (hair, locs and braids, barbering, skin, nails, lashes and brows, makeup, color), each with a typed field schema | P0 |
| REC-2 | Record | Every entry stores author, author role (client or provider) and verification state; edits are versioned, never overwritten | P0 |
| REC-3 | Record | Sensitivities and allergies as a dedicated, flagged section | P0 |
| REC-4 | Record | Export as JSON and PDF, photos included | P0 |
| SHARE-1 | Sharing | Expiring QR: opaque random token, 5-minute validity, single use, server-validated, no record data inside | P0 |
| SHARE-2 | Sharing | Grants by section, with photo toggle and duration: this visit, 30 days, until revoked | P0 |
| SHARE-3 | Sharing | Provider must be signed in to redeem; every read is logged; optional push to client on access | P0 |
| SHARE-4 | Sharing | Immediate revocation from the privacy center, enforced in the database | P0 |
| JRN-1 | Journey | Guided 4-angle photos, entries, self-measurements, timeline, comparison | P0 |
| JRN-2 | Journey | Goals, milestones, maintenance reminders | P1 |
| JRN-3 | Journey | Public sharing with watermark and per-image consent | P1 |
| DISC-1 | Discover | Search by location, category, availability, price, rating, verification, texture expertise | P1 |
| DISC-2 | Discover | Deterministic, explainable match rules; no private record data exposed in results | P1 |
| PROV-1 | Provider | Profile, services, prices, durations, availability rules, buffers, blocked dates | P0 |
| PROV-2 | Provider | Client list, authorized record view, structured visit notes, products and formulas | P0 |
| PROV-3 | Provider | Verification (identity, business, license where applicable) with admin review, jurisdiction, expiry and revocation | P1 |
| BOOK-1 | Booking | Book, reschedule, cancel; double booking prevented by a database exclusion constraint | P0 pilot-lite, P1 full |
| BOOK-2 | Booking | Deposits, cancellation policy, waitlist, reminders, check-in, completion, receipt, review request, rebook | P1 |
| PAY-1 | Payments | Stripe Connect onboarding, deposits, balances, tips, refunds, cancellation fees, dispute handling | P1 |
| MSG-1 | Messaging | 1:1 threads, appointment cards, attachments, block and report | P1 |
| PRIV-1 | Privacy | Authorized providers list, access history, revoke, export, account deletion | P0 |
| SUB-1 | Revenue | Provider Pro and Studio Pro subscriptions, trials, entitlements, dunning | P1 |
| ADM-1 | Admin | Users, verification queue, reports, disputes, feature flags, configuration, audit log | P0 minimal, P1 full |
| GROW-1 | Growth | Bring your stylist, client import (CSV, Square), claim-your-record invites | P0 |
| GROW-2 | Growth | Referrals, branded booking links, rebook prompts | P1 |
| STU-1 | Studio | Multiple providers, staff permissions, team schedules | P2 |

### Non-functional requirements

- **Security:** RLS on every table, no service-role key in clients, signed media URLs (short expiry), audit log for privileged actions, automated cross-tenant access tests in CI.
- **Privacy:** data minimization per category, no sale of data, consent records, retention schedule, counsel review before launch.
- **Accessibility:** WCAG 2.2 AA on web; platform accessibility APIs on mobile; 44 × 44 pt touch targets.
- **Performance:** cold start under 3 s on a mid-range Android; p95 API under 500 ms; images resized and served as WebP or AVIF.
- **Reliability:** daily backups, tested restore, idempotent webhooks, background jobs with retry.
- **Configurability:** prices, fees, credits and limits are database settings, never constants in app code.

### Out of scope for MVP

Community, product marketplace, AI visit notes, family profiles, multi-chair payouts, loyalty, Booksy and Vagaro import, automated license checks.

## 5. Recommended architecture and technology stack

Recommendation: approve the proposed stack with three adjustments: one shared mobile app for clients and providers, a separate admin app, and no custom API server in year one (Supabase Postgres with RLS is the API; Edge Functions and Next.js server routes handle the few privileged operations). Versions below were checked on 11 Dec 2026.

```mermaid
flowchart TB
  subgraph Clients
    M["Expo app (iOS, Android)<br/>client + provider roles"]
    W["Next.js web<br/>marketing, booking pages, provider dashboard"]
    A["Next.js admin<br/>separate domain, MFA"]
  end
  subgraph SB["Supabase (one project per environment)"]
    AU["Auth<br/>email, Apple, Google, MFA"]
    DB["Postgres + RLS<br/>records, grants, bookings, audit log"]
    ST["Storage<br/>private buckets, short signed URLs"]
    FN["Edge Functions<br/>QR redeem, webhooks, cron, queues"]
  end
  M & W & A -->|user JWT, RLS enforced| SB
  SB --> S1["Stripe Connect"] & S2["Expo Push"] & S3["Resend email"] & S4["Twilio SMS (P1)"] & S5["Sentry, PostHog"]
```

All authorization lives in Postgres row-level security, so the same rules protect mobile, web and admin. Anything that needs a secret (Stripe, QR redemption, webhooks, email, SMS) runs server-side only.

### Stack decisions

| Layer | Choice | Why | Alternative considered |
| --- | --- | --- | --- |
| Mobile | Expo (SDK 58, React Native 0.88, released 15 Oct 2026, [Expo](https://expo.dev/changelog/sdk-58)) + TypeScript + Expo Router | One code base for iOS and Android, OTA updates, managed builds | Flutter (no web code sharing); native (2 teams) |
| Client/provider split | One app, role-based navigation | Half the build, store review and release work; many providers are also clients | Two apps: cleaner store listings; revisit at Phase 7 if provider tools grow |
| Web | Next.js on Vercel: marketing, public booking pages, provider dashboard | SEO for booking pages, shared TS packages | Remix; Expo web (weak for SEO and dense dashboards) |
| Admin | Separate Next.js app, own domain, MFA, staff SSO | Smaller blast radius, stricter policies | Admin routes inside web app |
| Backend | Supabase: Postgres, Auth, Storage, Edge Functions, cron and queues | Managed, RLS-first, low fixed cost | Firebase (weaker relational and RLS model); Neon + custom API (more code) |
| Server state | TanStack Query | Caching, retries, offline-friendly | SWR |
| Client state | Zustand only where needed | Small and explicit | Redux Toolkit |
| Forms | React Hook Form + Zod; Zod schemas shared with the server | One validation source | Formik |
| Payments | Stripe Connect (Express accounts, destination charges) + Stripe Billing | Marketplace payouts, KYC handled by Stripe | Square (weaker platform model), Adyen (enterprise minimums) |
| Notifications | Expo Notifications; Resend email; Twilio SMS at P1 | Push is free; SMS only where it pays back | OneSignal |
| Observability | Sentry; PostHog (US or EU cloud) | Free tiers cover the pilot | Datadog (cost) |
| CI/CD | GitHub Actions, EAS Build and Update, Vercel previews | Standard, low cost | CircleCI |
| Repo | pnpm workspaces + Turborepo | Shared packages, cached builds | Nx (heavier) |

### Decisions that need care

- **Stripe pricing model.** With "Stripe handles pricing", connected accounts pay Stripe's fees and the platform pays no $2 monthly active account fee or 0.25% + 25¢ payout fee ([Stripe Connect pricing](https://stripe.com/connect/pricing)). Recommended for MVP; confirm with Stripe that destination charges with an application fee fit this model.
- **App Store rules for Provider Pro.** In-person beauty services paid in-app are physical services, outside Apple in-app purchase. Provider Pro is a digital subscription: sell it on the web dashboard. US apps may now link out to web checkout; Apple's commission on link-outs was not set as of 12 Sep 2026 ([Mac Observer](https://www.macobserver.com/news/app-store-link-out-commission-rate-not-set-us/)). Treat as an open risk.
- **Compliance tier.** Supabase SOC 2 reports and HIPAA add-ons are on the Team plan ($599/month), not Pro ([Supabase pricing](https://supabase.com/pricing)). Not needed for MVP if counsel confirms the data is not HIPAA-covered.
- **No microservices, no Kubernetes, no separate API server** until a measured bottleneck requires it.

## 6. Repository structure

One pnpm + Turborepo monorepo in the existing `mariomitchell78/ofalltradzz` repository. The current prototype moves to `prototype/` and keeps publishing to GitHub Pages, so nothing that works today is removed. Moving it changes the Pages build path, so that step needs your approval in Phase 1.

```
ofalltradzz/
  apps/
    mobile/            Expo app (client + provider roles), Expo Router
    web/               Next.js: marketing, booking pages, provider dashboard
    admin/             Next.js: internal admin, separate deploy
  packages/
    ui/                Design tokens + cross-platform primitives
    tokens/            Color, type, spacing, radius, shadow (JSON -> TS, CSS vars)
    schemas/           Zod schemas shared by apps and functions
    api/               Typed Supabase client, query keys, hooks
    config/            ESLint, TS, Prettier, Jest presets
    analytics/         Event names + typed PostHog wrapper
  supabase/
    migrations/        Ordered SQL migrations (source of truth)
    functions/         Edge Functions: qr-issue, qr-redeem, stripe-webhook, notify
    seed.sql           Sample data from the prototype scenario
    tests/             pgTAP RLS and permission tests
  e2e/                 Maestro (mobile) + Playwright (web) suites
  docs/
    phase-0/           This baseline
    adr/               Architecture decision records
    runbooks/          Deploy, restore, incident response
  prototype/           Current index.html (GitHub Pages)
  .github/workflows/   ci.yml, mobile-build.yml, db-migrate.yml
  .env.example         Per-app env templates, no secrets
  CHANGELOG.md
```

**Conventions:** feature branches named `feat/`, `fix/`, `docs/`; small commits; PRs require green CI and one review; Conventional Commits drive the changelog. Secrets live in GitHub Actions secrets, EAS secrets and Vercel env vars, never in the repo.

## 7. Database schema and entity relationship diagram

The schema has 44 tables in 7 domains. Each fact has one home: money lives in Stripe and is mirrored by reference only; a record entry is append-only with versions; a share grant is the only path for a provider to read a client record.

```mermaid
erDiagram
  profiles ||--o{ user_roles : has
  profiles ||--o| client_profiles : is
  profiles ||--o| provider_profiles : is
  studios ||--o{ studio_locations : has
  studios ||--o{ staff_memberships : employs
  provider_profiles ||--o{ staff_memberships : joins
  provider_profiles ||--o{ services : offers
  service_categories ||--o{ services : groups
  provider_profiles ||--o{ availability_rules : sets
  provider_profiles ||--o{ verification_records : holds
  client_profiles ||--|| beauty_records : owns
  beauty_records ||--o{ record_sections : contains
  record_sections ||--o{ record_entries : contains
  record_entries ||--o{ record_entry_versions : versions
  record_entries ||--o{ progress_photos : attaches
  client_profiles ||--o{ beauty_goals : sets
  record_entries }o--o{ products : references
  client_profiles ||--o{ share_grants : grants
  provider_profiles ||--o{ share_grants : receives
  share_grants ||--o{ share_grant_sections : scopes
  share_grants ||--o{ qr_tokens : issued_by
  share_grants ||--o{ access_logs : logs
  client_profiles ||--o{ appointments : books
  provider_profiles ||--o{ appointments : serves
  services ||--o{ appointments : for
  appointments ||--o{ appointment_status_history : tracks
  appointments ||--o| visit_notes : documents
  appointments ||--o{ payments : paid_by
  payments ||--o{ refunds : reverses
  provider_profiles ||--o| payout_accounts : paid_to
  appointments ||--o| reviews : reviewed_in
  conversations ||--o{ conversation_members : has
  conversations ||--o{ messages : contains
  provider_profiles ||--o{ subscriptions : buys
  subscriptions ||--o{ entitlements : grants
  profiles ||--o{ notifications : receives
  profiles ||--o{ referrals : refers
  profiles ||--o{ admin_audit_logs : acts
```

### Tables by domain

| Domain | Tables | Key design points |
| --- | --- | --- |
| Identity | profiles, user\_roles, client\_profiles, provider\_profiles | profiles.id = auth.users.id; roles are rows (client, provider, studio\_owner, studio\_staff, admin, support), never a column on the client |
| Business | studios, studio\_locations, staff\_memberships, service\_categories, services, availability\_rules, availability\_exceptions | staff\_memberships carries a permission set (jsonb of scoped grants) |
| Record | beauty\_records, record\_sections, record\_entries, record\_entry\_versions, progress\_photos, beauty\_goals, products, entry\_products | entries carry author\_id, author\_role, source (client, provider, import) and verified flag; versions are insert-only |
| Sharing | share\_grants, share\_grant\_sections, qr\_tokens, access\_logs | grants have scope, include\_photos, starts\_at, expires\_at, revoked\_at; qr\_tokens store only a SHA-256 hash, expires\_at (5 min), used\_at |
| Booking | appointments, appointment\_status\_history, visit\_notes, waitlist\_entries, reviews | `EXCLUDE USING gist (provider_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE status IN ('pending','confirmed')` prevents double booking |
| Money | payments, refunds, payout\_accounts, subscriptions, entitlements, platform\_settings | amounts in integer cents with currency; Stripe IDs unique; fees and prices read from platform\_settings |
| Ops | conversations, conversation\_members, messages, notifications, referrals, verification\_records, reports, feature\_flags, admin\_audit\_logs, webhook\_events | webhook\_events.stripe\_event\_id unique for idempotency; admin\_audit\_logs is insert-only |

### Required indexes (initial)

- `share_grants (provider_id, client_id) WHERE revoked_at IS NULL` and `(expires_at)`: hot path for RLS checks.
- `qr_tokens (token_hash)` unique; `access_logs (grant_id, created_at desc)`.
- `appointments (provider_id, starts_at)`, `(client_id, starts_at)` and the gist exclusion index above.
- `record_entries (section_id, created_at desc)`; `messages (conversation_id, created_at desc)`.
- `services (category_id)`; provider search uses PostGIS `geography` on studio\_locations with a GiST index.

### Migration strategy

- SQL migrations in `supabase/migrations`, generated with the Supabase CLI, reviewed in PRs, applied by CI: local, then staging on merge, then production on tagged release with your approval.
- Forward-only migrations; destructive changes in two steps (expand, backfill, then contract in a later release).
- Generated TypeScript types committed from the schema; CI fails if types drift.
- Seed data only for local and staging; production never receives seeds.

## 8. API and authorization architecture

Three API surfaces, one authorization model. Clients call Postgres through the Supabase client with the user's JWT, so RLS decides every read and write. Operations that need secrets or must be atomic across systems go through Edge Functions or Postgres RPC functions.

### API surfaces

| Surface | Used for | Auth |
| --- | --- | --- |
| PostgREST (tables and views) | CRUD on own data: record entries, goals, services, availability, messages | User JWT + RLS |
| Postgres RPC (`security definer`, narrow) | Atomic operations: `book_appointment`, `create_share_grant`, `revoke_grant`, `complete_visit` | User JWT; function re-checks caller |
| Edge Functions | `qr-issue`, `qr-redeem`, `stripe-webhook`, `stripe-onboard`, `notify`, `export-record`, `delete-account` | User JWT, or Stripe signature for webhooks |

### Key contracts (abridged)

| Call | Input | Output | Rules |
| --- | --- | --- | --- |
| `POST /qr-issue` | sections\[\], include\_photos, duration (visit, 30d, until\_revoked) | token (32 random bytes, base64url), expires\_at (+5 min) | Client only; stores hash; rate limit 10 per minute |
| `POST /qr-redeem` | token | grant\_id, client display name, scoped sections | Signed-in provider with verified email; single use; creates grant; logs access; optional push to client |
| `rpc book_appointment` | service\_id, starts\_at, share\_grant? | appointment\_id, status | Exclusion constraint prevents overlap; deposit intent created after insert |
| `rpc revoke_grant` | grant\_id | ok | Owner only; sets revoked\_at; effective on next query |
| `POST /stripe-webhook` | Stripe event | 200 | Signature verified; event id stored before processing; replay safe |

### Authorization model

- **Roles** live in `user_roles` and are copied into the JWT as custom claims by an auth hook, for fast RLS checks. The database remains the source of truth.
- **Clients** read and write only rows where `client_id = auth.uid()`.
- **Providers** read client record data only through a helper, `has_active_grant(client_id, section_id)`, that checks for an unrevoked, unexpired grant covering that section. Photos need `include_photos = true`.
- **Studio staff** see appointments and clients assigned to them via `staff_memberships`; studio owners see studio aggregates, not record contents, unless a grant names them.
- **Admins** have no blanket record access. Support access to a record needs a time-boxed "break glass" grant with a reason, logged to `admin_audit_logs` and visible to the client.
- **Media:** private buckets; storage RLS mirrors table RLS; signed URLs expire in 5 minutes.
- **Service role** key exists only in Edge Functions and CI secrets.

### Abuse controls

Rate limits on auth, QR issue and redeem, messaging and invites; CAPTCHA on web sign-up; block and report on profiles and messages; anomaly alert when one provider redeems many grants quickly.

## 9. Feature prioritization

Priority follows one question: does it prove that providers open client records and clients return between visits? Features that prove it come first; features that monetize it come after the pilot shows it.

| Tier | Features | Why now or later |
| --- | --- | --- |
| P0, MVP pilot | Auth and roles; beauty record (all 8 categories, provenance, versions); QR share with grants and revocation; privacy center (log, revoke, export, delete); hair journey photos and timeline; provider profile, services, availability; simple booking with no payment; client list and visit notes; CSV and Square import with claim invites; bring your stylist; push reminders; minimal admin (users, verification queue, flags, audit log) | Proves the core loop with the least money-handling risk |
| P1, after pilot gate | Stripe Connect deposits, balances, tips, refunds; cancellation policies and no-show fees; messaging; discover with explainable matching; verification badges; reviews; rebooking prompts; public booking pages; Provider Pro subscription; SMS reminders with opt-in; referrals | Monetization and growth, built once usage is real |
| P2, after retention proven | Studio Pro (multi-provider, staff permissions, team calendar); advanced analytics; waitlist automation; portfolio import (Instagram professional accounts); loyalty | Larger accounts, higher price point |
| P3, Phase 7 | AI visit notes; family profiles; community; product marketplace; multi-chair payout splits; city expansion | Each needs separate validation, vendors or legal review |

**Deliberately deferred:** in-app community (moderation cost), automated license checks (state-by-state feasibility), Booksy and Vagaro import (no confirmed public API), face blurring (on-device ML work).

## 10. Development roadmap

The roadmap runs about 48 weeks to public launch with 2 to 3 engineers and part-time design, with a closed pilot gate after week 14. Durations are planning estimates with roughly ±30% uncertainty until Phase 1 velocity is measured.

```mermaid
gantt
  title Estimated weeks from Phase 1 start (2 to 3 engineers, not yet dated)
  dateFormat X
  axisFormat %s
  section Build
  1 Foundation            :0, 6
  2 Core differentiator   :6, 14
  Pilot gate              :milestone, 14, 0
  3 Marketplace (pilot runs) :14, 24
  4 Provider tools        :24, 32
  5 Revenue and admin     :32, 40
  6 Launch preparation    :40, 48
  Launch gate             :milestone, 48, 0
  7 Expansion (after validation) :48, 52
```
Pilot gate: 10+ providers live; 50% of their visits open a record grant; no critical security defects. Launch gate: critical flows pass QA, counsel sign-off.

| Phase | Main outputs | Estimate (engineer-weeks) |
| --- | --- | --- |
| 1. Foundation | Monorepo, tokens and UI kit, auth and roles, core schema and RLS, CI/CD, test harness, environments | 14 to 18 |
| 2. Core differentiator | Home, record (8 categories), journey photos, QR sharing, privacy center, provider record view, visit notes, import and invites | 18 to 24 |
| 3. Marketplace | Onboarding, verification queue, discover, profiles, scheduling, booking with deposits, messaging, Stripe Connect | 22 to 28 |
| 4. Provider tools | Dashboard, client management, calendar, revenue, rebooking, public booking pages | 16 to 20 |
| 5. Revenue and admin | Subscriptions, entitlements, admin dashboard, analytics, referrals | 16 to 20 |
| 6. Launch preparation | Security review, full QA, performance, accessibility, store submissions, beta | 14 to 18 |
| Total to launch |  | 100 to 128 |

If the pilot gate fails, Phases 3 to 5 pause and the team iterates on Phase 2 instead of building payments on an unproven loop.

## 11. MVP scope

The MVP is the P0 tier: a closed pilot in one city (Las Vegas, matching the prototype, to be confirmed) with 10 to 20 providers in hair, locs and barbering and their existing clients. It ships on TestFlight and Google Play internal testing, plus the web booking page. It handles no money.

**In the MVP**

- Client: sign-up (email, Apple, Google), onboarding with service picks, home, My Beauty record across 8 categories, hair journey photos and timeline, QR check-in with scoped grants, privacy center (access log, revoke, export JSON and PDF, delete), visits list, push reminders, bring your stylist.
- Provider: sign-up and profile, services and availability, client list, QR scan and authorized record view, visit notes with products and formulas, manual booking and simple client self-booking with no payment, CSV and Square import, claim-your-record invites.
- Admin: users, verification queue (manual), feature flags, platform settings, audit log viewer.
- Platform: RLS on every table, cross-user access tests, Sentry, PostHog events for the pilot metrics, daily backups.

**Not in the MVP:** payments and deposits, subscriptions, discover marketplace, reviews, messaging (pilot uses SMS or phone outside the app), studio features, SMS reminders, referrals with credits.

**MVP acceptance criteria**

1. A client can create a record, share selected sections by QR, and the provider sees only those sections until expiry or revocation, verified by automated tests.
2. Revocation takes effect on the provider's next request.
3. Every provider read of a record appears in the client's access log.
4. A provider can complete a visit with notes that show as "provider-entered" in the client's record.
5. Export produces a complete JSON and a readable PDF; deletion removes personal data per the retention policy.
6. No critical or high security findings open; WCAG AA checks pass on core flows.

## 12. Estimated infrastructure and operating costs

Infrastructure stays under about $100 per month through the pilot and roughly $200 per month at launch; people, legal and marketing dominate spend, not hosting. Prices were checked on 11 Dec 2026 from each vendor's pricing page; rows marked "approx." are from memory and need confirming.

| Service | Pilot (to 500 users) | Launch (to 10k MAU) | Growth (to 100k MAU) | Source |
| --- | --- | --- | --- | --- |
| Supabase (prod + staging) | $35: Pro $25 incl. $10 compute credit, + $10 second Micro | \~$50: Small compute $15 | \~$225: Medium $60, PITR 7 days $100, overages | [Supabase](https://supabase.com/pricing) |
| Vercel (web + admin) | $40: Pro, 2 seats at $20 | $40 | $60: 3 seats | [Vercel](https://vercel.com/docs/plans/hobby-plan) |
| Expo EAS | $0: Free, 15 iOS + 15 Android builds, 1,000 update MAU | $19: Starter, $45 build credit, 3,000 MAU | $199: Production, 50,000 MAU | [Expo](https://expo.dev/pricing) |
| Sentry | $0: Developer, 5k errors | $29: Team, 50k errors | $29 to $89 | [Sentry](https://sentry.io/pricing/) |
| PostHog | $0: 1M events free | $0 | \~$50: $0.00005 per event above 1M | [PostHog](https://posthog.com/pricing) |
| Resend email | $0: 3,000 per month | $20: 50,000 per month | $35: 100,000 per month | [Resend](https://resend.com/pricing) |
| Twilio SMS (P1) | $0 | \~$1.15 number + $0.0123 per segment incl. carrier fee + 10DLC registration (fee not published on page) | usage | [Twilio](https://www.twilio.com/en-us/sms/pricing/us) |
| App stores | Apple $99 per year, Google $25 once (approx.) | same | same |  |
| Domain, Google Workspace | \~$20 (approx.) | \~$30 | \~$60 |  |
| **Monthly total, excl. usage** | **\~$100** | **\~$200** | **\~$650** |  |

**Per-transaction costs (P1 onward)**

- Card processing: 2.9% + 30¢ per charge in the US ([Stripe](https://stripe.com/pricing)). Under "Stripe handles pricing", the provider pays this, as with incumbents.
- If OFALLTRADZZ handles Connect pricing instead: $2 per monthly active account plus 0.25% + 25¢ per payout, and 1099 e-filing at $2.99 each ([Stripe Connect](https://stripe.com/connect/pricing)).
- Stripe Billing for Pro subscriptions: 0.7% of billing volume ([Stripe Billing](https://stripe.com/en-us/billing/pricing)).
- SMS reminders: about 2.5¢ per booking for two single-segment texts.

**One-time and non-infrastructure (assumptions, not quotes)**

- Legal: privacy policy, terms, marketplace terms, state privacy review: budget $8k to $20k.
- Photography with model releases: $2k to $6k for a first diverse library.
- Security review or penetration test before launch: $5k to $15k.
- Team cost is the main lever and is set by you in the financial model.

## 13. Startup financial model

In the base case the platform breaks even on a monthly basis in month 33 after launch and needs about $520k of total funding (the $250k starting-cash placeholder plus a further $267k). The conservative case never breaks even within 36 months; the optimistic case does in month 9. Every input is an unvalidated hypothesis, and the team cost is a $25k per month placeholder for you to set.

The workbook is `ofalltradzz-financial-model.xlsx` (attached and committed to `docs/phase-0/`). Inputs live on one Assumptions sheet with three scenario columns; each scenario has its own 36-month sheet of live formulas, and a Summary sheet compares them.

### Key assumptions

| Input | Conservative | Base | Optimistic |
| --- | --- | --- | --- |
| New providers in month 1, monthly growth | 10, +3% | 20, +5% | 30, +7% |
| Provider monthly churn | 6% | 4% | 2.5% |
| Active providers taking payments in-app | 40% | 60% | 75% |
| Paid bookings per paying provider per month | 25 | 40 | 55 |
| Average appointment value | $85 | $100 | $115 |
| Platform fee on processed GMV (Pro pays half) | 1.0% | 1.5% | 2.0% |
| Provider Pro conversion at $29.99 | 4% | 8% | 12% |
| Studio Pro accounts at $79.99 (% of providers) | 0.5% | 1.5% | 3% |
| Marketing cost per new provider | $150 | $100 | $60 |
| Team (placeholder) + other fixed per month | $27,000 | $26,500 | $26,500 |

### Results

| Metric | Conservative | Base | Optimistic |
| --- | --- | --- | --- |
| Active providers, month 12 / 36 | 106 / 310 | 263 / 1,236 | 478 / 3,481 |
| GMV processed, month 36 | $263,546 | $2,966,292 | $16,511,242 |
| Net platform revenue, month 36 | $3,079 | $47,163 | $331,290 |
| of which subscription MRR, month 36 | $496 | $4,448 | $20,879 |
| Gross margin, month 36 | 68% | 93% | 97% |
| Net platform revenue, months 1 to 36 | $56,484 | $696,603 | $4,088,171 |
| Lowest cash balance | -$782,199 | -$267,499 | $129,863 |
| First month with positive net income | not within 36 | 33 | 9 |

### What the model says

- **GMV is not revenue.** Base month-36 GMV of $2.97M yields $47k of platform revenue, a 1.6% effective take.
- **Transaction fees, not subscriptions, carry revenue.** At 8% conversion, Pro is under 10% of revenue in every scenario. Pro must be justified by retention or by a much higher conversion, not assumed as the revenue engine.
- **Payments adoption is the biggest lever.** Revenue scales with the share of providers who take payments in-app and their booking volume; this is what the pilot must measure first.
- **Gross margin is high once volume exists**; the conservative case's lower margin comes from fixed infrastructure and support spread over few providers.

Processing fees are excluded from platform revenue because, under the recommended "Stripe handles pricing" model, providers pay them; a toggle on the Assumptions sheet adds Connect fees if you choose to absorb them.

## 14. Monetization validation strategy

Each pricing hypothesis gets a cheap test with a pass mark set in advance, run before the feature that monetizes it is built. Prices, fees and credits live in `platform_settings`, so tests change configuration, not code.

| Hypothesis | Test | When | Pass mark (proposed) | Metric |
| --- | --- | --- | --- | --- |
| Providers will open client records at the chair | Pilot with QR sharing | Phase 2 pilot | 50% of app-booked visits open a grant | Grant redemptions per visit |
| Clients return between visits | Journey and reminders in pilot | Phase 2 pilot | 25% weekly active clients without a visit that week | WAU / clients |
| Providers will take deposits in-app | Offer deposits to pilot providers before building checkout (concierge, Stripe payment links) | Weeks 10 to 14 | 50% of pilot providers enable deposits | Opt-in rate |
| Deposits reduce no-shows | Compare no-show rate before and with deposits | Pilot | -30% relative | No-show rate |
| A 1.5% platform fee is acceptable | Price page A/B in provider onboarding: 1%, 1.5%, 2% | Phase 3 | Under 10% drop in payments opt-in between 1% and 1.5% | Opt-in by arm |
| Providers will pay $29.99 for Pro | Fake-door "Start trial" on the Pro screen, then 30-day trial | Phase 4 | 8% of active providers start a trial; 40% of trials convert | Trial start, trial-to-paid |
| Studios will pay $79.99 | 10 studio-owner interviews with a priced proposal; 3 letters of intent | Phase 4 | 3 of 10 sign an LOI | LOIs |
| Clients do not need to pay | Keep the client app free; ask willingness to pay for premium tools in a survey | Phase 5 | Informational only | Survey |
| Referral credits pay back | Credits funded per acquired paying provider, capped | Phase 5 | Credit cost under 50% of CAC | Credit cost per activated provider |

**Rules for every test:** sample size and duration agreed before launch; results recorded even when negative; no dark patterns; fees disclosed before payment; the client record is never sold, used for ads, or monetized as data.

**Later opportunities to test only after retention is proven:** new-client acquisition fee for marketplace-sourced bookings (Booksy-style), premium provider placement clearly labelled as sponsored, studio enterprise plans, provider education, product affiliates with disclosure.

## 15. QA and security strategy

The highest-risk defect in this product is one user seeing another user's record, so permission tests are first-class: they run on every pull request and block merge. Nothing is reported as passing unless a CI run shows it.

### Test layers

| Layer | Tool | Scope | Gate |
| --- | --- | --- | --- |
| Unit | Vitest / Jest | Pure logic: scheduling, fee math, grant expiry | Every PR |
| Component | React Native Testing Library, Testing Library | UI states: loading, empty, error | Every PR |
| Database permissions | pgTAP on a local Supabase | Every RLS policy, as each role, including cross-tenant denial | Every PR, blocking |
| API / integration | Vitest against local Supabase + Edge Functions | QR issue and redeem, booking RPC, webhooks | Every PR |
| End to end | Maestro (mobile), Playwright (web) | Critical journeys listed below | Nightly + release |
| Payments | Stripe test mode, test clocks, CLI webhook replay | Deposits, refunds, disputes, subscription lifecycle | Release |
| Accessibility | axe (web), manual VoiceOver and TalkBack | WCAG 2.2 AA on core flows | Release |
| Performance | Lighthouse CI, Flashlight on Android | Load time, frame rate | Release |
| Security | Semgrep, dependency audit, Dependabot, secret scanning; external pen test before launch | OWASP ASVS L2 and MASVS | Every PR; pen test at Phase 6 |

### Critical journeys that must pass before any release

1. Sign up, verify email, choose role, sign in, recover account.
2. Client creates a record entry, issues QR, provider redeems, sees only granted sections.
3. Client revokes; the provider's next request is denied.
4. Expired or reused QR token is rejected.
5. Provider A cannot read provider B's clients, notes or payouts; client A cannot read client B.
6. Booking two clients into the same slot fails for the second.
7. Export and account deletion complete.
8. (P1) Deposit, balance, tip, refund and webhook replay produce one correct ledger entry each.

### Security controls

- Auth: Supabase Auth, short-lived JWTs with refresh rotation, MFA for providers with payouts and all admins, rate-limited sign-in.
- Data: RLS default-deny on every table; private storage buckets; signed URLs of 5 minutes; encryption in transit (TLS) and at rest (provider-managed).
- Secrets: never in clients or the repo; GitHub, EAS and Vercel secret stores; rotation runbook.
- Webhooks: Stripe signature verification and idempotency via unique event IDs.
- Logging: append-only admin audit log; record access log visible to clients; Sentry with PII scrubbing.
- Operations: daily backups, a restore drill each quarter, an incident response runbook with a 72-hour notification checklist for counsel.

### QA report format

Every QA run is recorded as: Test ID, feature, expected, actual, status (pass, fail, blocked), severity, reproduction steps, recommended fix. Critical and high severity failures block release.

## 16. Risk register

The two risks that could end the company are the cold start and a privacy breach; both have mitigations in the plan. Likelihood (L) and impact (I) are scored 1 to 5.

| ID | Risk | L | I | Mitigation | Owner |
| --- | --- | --- | --- | --- | --- |
| R1 | Two-sided cold start: clients' records have no readers, providers see no clients | 4 | 5 | Provider-led launch with import and claim invites; one city; pilot gate before marketplace spend | Product |
| R2 | Unauthorized record access or data breach | 2 | 5 | RLS default-deny, blocking permission tests, audit logs, pen test, incident runbook | Engineering |
| R3 | Health-adjacent data triggers state privacy laws (for example Washington My Health My Data) | 3 | 4 | Counsel review before pilot; consent capture; data minimization; geo-scoped launch | Rio + counsel |
| R4 | Providers will not move payments from existing tools | 4 | 4 | Validate with concierge deposits before building; integrate rather than replace where possible | Product |
| R5 | Provider Pro converts too low to matter | 4 | 3 | Fake-door and trial tests; revenue model does not depend on Pro | Product |
| R6 | Apple rejects the app or the Pro purchase flow | 2 | 4 | Sell Pro on web; physical services outside IAP; follow link-out rules as they settle | Engineering |
| R7 | Misleading verification or "Licensed" claims | 3 | 4 | Badges only from verified records with expiry; copy reviewed by counsel; no state-board claim until automated | Product |
| R8 | Import integrations unavailable (Booksy, Vagaro) | 4 | 2 | CSV and Square first; contact vendors before promising | Engineering |
| R9 | Photography rights and consent for marketing and before/after | 3 | 3 | Model releases; per-image client consent stored and revocable | Design |
| R10 | Scope creep across 7 platforms | 4 | 4 | Phase gates; P0 list frozen per phase; changes need your approval | Rio |
| R11 | Vendor price changes or lock-in (Supabase, Expo, Vercel) | 2 | 2 | Standard Postgres, SQL migrations, portable Next.js; monthly cost review | Engineering |
| R12 | SMS compliance (TCPA, A2P 10DLC) | 3 | 3 | Push first; explicit SMS opt-in; registered campaign before sending | Engineering |
| R13 | Minors' data if family profiles ship | 2 | 4 | Deferred to Phase 7 with counsel review (COPPA under 13) | Rio + counsel |
| R14 | Runway shorter than time to break-even | 4 | 5 | Base case needs about $520k; pilot gate limits spend; set real team cost in the model | Rio |
| R15 | Logo master file missing; colors confirmed only from CSS | 3 | 2 | Get master files before Phase 1 tokens are frozen | Rio |

## 17. Phase 1 implementation plan

Phase 1 delivers a working, secure foundation in about 6 weeks: monorepo, design system, environments, authentication with roles, the core schema with RLS and CI that blocks merges on permission tests. No product features beyond sign-in and role selection ship in this phase.

### Objectives

1. Monorepo with `apps/mobile`, `apps/web`, `apps/admin` and shared packages, building in CI.
2. Design tokens from the approved palette (dark and light) and 15 base components: button, icon button, text field, select, toggle, chip, card, list row, tab bar, header, modal sheet, toast, skeleton, empty state, error state.
3. Supabase local, staging and production projects; migrations applied by CI.
4. Auth: email with verification, Apple, Google, recovery, role selection, MFA for admins.
5. Schema for identity, roles, profiles and platform settings, with RLS and pgTAP tests; the remaining domains as reviewed migration drafts.
6. Sentry and PostHog wired with an event naming convention; feature flags table.

### Affected components

New: everything under `apps/`, `packages/`, `supabase/`, `.github/workflows/`. Moved: `index.html` to `prototype/` with the Pages workflow updated (needs your approval). No existing asset is deleted.

### Work plan

| Week | Work | Output |
| --- | --- | --- |
| 1 | Monorepo, lint, TS, CI skeleton, ADRs 001 to 005, env templates | Green CI on an empty app shell |
| 2 | Tokens package, base components, Storybook (web) and a mobile gallery screen | Reviewed design system v0 |
| 3 | Supabase projects, identity schema, RLS, pgTAP harness, seed data | Permission tests in CI |
| 4 | Auth flows on mobile and web, role selection, session handling | Sign-up to home on both platforms |
| 5 | Admin app shell with MFA, feature flags, platform settings, audit log | Admin sign-in and audited setting change |
| 6 | Hardening: rate limits, Sentry, PostHog, EAS internal builds, docs, QA report | Phase 1 demo and report |

### Key decisions to record as ADRs

ADR-001 monorepo tooling; ADR-002 one role-based mobile app; ADR-003 Supabase RLS as the authorization layer; ADR-004 separate admin app; ADR-005 Stripe Connect pricing model (decision deferred to Phase 3, recorded as open).

### Risks in this phase

Sign in with Apple and Google setup needs your developer accounts; OTP email deliverability needs a verified domain; token freeze depends on the logo master file.

### Cost and effort

14 to 18 engineer-weeks. New spend: about $100 per month (Supabase Pro with staging, Vercel Pro 2 seats), plus Apple Developer $99 per year and Google Play $25 once. Each paid service is activated only with your approval.

### Acceptance criteria

- [ ] `pnpm install && pnpm turbo build test` passes from a clean clone and in CI.
- [ ] A new user can sign up by email, Apple or Google on iOS, Android and web, verify email, choose a role and sign out and in again.
- [ ] Admin sign-in requires MFA; non-admins get 403 on every admin route.
- [ ] Every table in the Phase 1 schema has RLS enabled and at least one allow and one deny pgTAP test per role; a deliberately broken policy fails CI.
- [ ] No service-role key appears in any client bundle (CI check).
- [ ] Tokens render the approved palette in dark and light modes; core components pass axe and contrast checks.
- [ ] Staging deploys automatically on merge; production requires a manual approval step.
- [ ] Phase 1 report lists modified files, actual test results and open defects.

## Sources

All opened on 11 Dec 2026 unless noted.

- [Prototype](https://mariomitchell78.github.io/ofalltradzz/) and [source repository](https://github.com/mariomitchell78/ofalltradzz), commit cd2ceb1
- [Supabase pricing](https://supabase.com/pricing)
- [Stripe Connect pricing](https://stripe.com/connect/pricing), [Stripe pricing](https://stripe.com/pricing), [Stripe Billing pricing](https://stripe.com/en-us/billing/pricing)
- [Expo pricing](https://expo.dev/pricing), [Expo SDK 58 changelog](https://expo.dev/changelog/sdk-58)
- [Vercel Hobby and Pro plans](https://vercel.com/docs/plans/hobby-plan), [Vercel fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
- [Sentry pricing](https://sentry.io/pricing/), [PostHog pricing](https://posthog.com/pricing), [Resend pricing](https://resend.com/pricing), [Twilio US SMS pricing](https://www.twilio.com/en-us/sms/pricing/us)
- [Meta: update on Instagram Basic Display API](https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api)
- [Mac Observer: Apple link-out commission not set](https://www.macobserver.com/news/app-store-link-out-commission-rate-not-set-us/) (article dated 12 Sep 2026)
- [GlossGenius: salon booking software cost comparison](https://glossgenius.com/blog/how-much-does-salon-booking-software-cost) (a competitor's page; treat as indicative)
