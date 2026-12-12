# Phase 6 launch slice 6: store readiness (nothing submitted)

Nothing here is sent to Apple or Google. Submitting needs Rio's yes, the developer accounts (E4), and the logo (D2).

## What is ready

| Item | Status | Where |
| --- | --- | --- |
| Bundle id and package name | `com.ofalltradzz.app` on both stores | `apps/mobile/app.json` |
| Build profiles | `pilot`: an installable test build (TestFlight / internal) that follows the **live** update channel, so testers get the real backend. `production`: store build on its own `production` channel, build number raised automatically | `apps/mobile/eas.json` |
| Permission texts | Camera (photos, before and after, license, share codes) and Photos. Microphone and Android audio recording are blocked | `app.json` |
| Export compliance | Marked as using only standard encryption (HTTPS), so App Store Connect doesn't ask on every build | `app.json` (`ITSAppUsesNonExemptEncryption: false`) |
| Store text | Name, subtitle, description, keywords, categories, review notes | [listing.md](listing.md) |
| Privacy answers | Apple privacy labels and Google data safety, matched to what the app stores | [privacy-labels.md](privacy-labels.md) |
| Privacy policy and terms | Drafts for the lawyer (E6), not published | [privacy-policy-draft.md](privacy-policy-draft.md), [terms-draft.md](terms-draft.md) |
| Account deletion in the app | Built (Privacy > Delete my account). Both stores require it. The server part is waiting on slice 2 | `app/privacy.tsx`, `supabase/functions/delete-account` |

## What is missing, and who unblocks it

| Item | Why it blocks | Who |
| --- | --- | --- |
| **App icon and splash** | `assets/icon.png` is still Expo's placeholder. Stores reject placeholder icons | Rio: logo file (D2). I make every size from it |
| Apple Developer account ($99 a year) and Google Play account ($25 once) | Needed to build for TestFlight and to submit | Rio (E4, paid) |
| Privacy policy and terms URLs | Both stores need a public link | Lawyer review (E6), then I publish them on the GitHub Pages site |
| Screenshots | 6.9" iPhone and Android phone sizes | I make them from the pilot build once the icon exists |
| Support email | Shown on the store page and in the policy | Rio |
| Push, account deletion on the server | Reviewers try both | Slice 2 (E1) |
| Sign in with Apple | The app has the button, and Apple requires it when other social sign-ins exist. It needs the Apple account to configure | Rio (E4) |

## Notes

- `pilot` builds start with the JavaScript bundled at build time, then download the latest live update on the next launch. The first open after install may show demo mode for a moment on a slow network.
- The deep link `ofalltradzz://` (used by the booking web page) starts working in these builds. It never worked in Expo Go.
