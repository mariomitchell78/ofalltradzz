# Try the app on your phone (Expo Go, no accounts needed)

The mobile app runs in **demo mode** whenever no Supabase project is configured. Demo mode needs no accounts and no server: any email and password work, and everything you enter stays on your phone. It is for trying the screens and flows, not for real data.

## One-time setup

1. On your phone, install **Expo Go** from the App Store or Google Play.
2. On your computer, install **Node.js 22** from https://nodejs.org (the LTS installer is fine).
3. Open a terminal and turn on pnpm (it ships with Node):
   ```bash
   corepack enable
   ```
4. Get the code:
   ```bash
   git clone https://github.com/mariomitchell78/ofalltradzz.git
   cd ofalltradzz
   git checkout feat/phase-1-foundation
   pnpm install
   ```

## Every time you want to try it

1. Put your phone and computer on the same Wi-Fi.
2. In the `ofalltradzz` folder, run:
   ```bash
   pnpm mobile
   ```
3. A QR code appears in the terminal.
   - **iPhone:** open the Camera app and point it at the QR code, then tap the banner to open in Expo Go.
   - **Android:** open Expo Go and tap "Scan QR code".
4. The app opens on the sign-in screen with a "Demo mode" note.

## What to try

1. Tap **New here? Create your record**, fill in any name, email and a password of 10+ characters, accept the terms, and create the account.
2. Pick **I get beauty services** to see the client tabs: Home, Discover, My Beauty, Visits, Inbox.
3. On Home, tap **I also provide services** to switch to the provider tabs: Today, Clients, Calendar, Inbox, Studio.
4. Use **Sign out** on Home or Studio, then sign back in with the same email.
5. Switch your phone between dark and light mode to see both themes.

## If it doesn't connect

- Different networks or a strict office Wi-Fi: stop it with `Ctrl+C` and run `pnpm --filter @ofalltradzz/mobile exec expo start --tunnel` (it may offer to install a helper; say yes). Then run `pnpm turbo run build --filter=./packages/*` first if you skipped `pnpm mobile`.
- "Incompatible SDK" in Expo Go: update Expo Go from the store. This app uses Expo SDK 58.
- Fresh pull of new code: run `pnpm install` again before `pnpm mobile`.

## Later: real accounts

When a Supabase project exists (its free tier works for testing), put its URL and publishable key in `apps/mobile/.env` (see `.env.example`). The app then uses the real backend instead of demo mode, with no code change.

## Option without a computer: publish to Expo Go

The `Publish to Expo Go` workflow (`.github/workflows/expo-preview.yml`) bundles the
app with EAS Update and publishes it to the `preview` branch of an Expo project.

1. Create an access token at expo.dev (Account settings > Access tokens).
2. Save it as the repository secret `EXPO_TOKEN` (GitHub > Settings > Secrets and variables > Actions).
3. Run the workflow from the Actions tab, or push a change under `apps/mobile` or `packages`.
4. Open the run summary. It links the update page with a QR code to scan in Expo Go.
   If you are signed in to Expo Go with the same account, the project also appears there.

Without the secret the workflow skips publishing. No Supabase values are set, so the
published app runs in demo mode. Expo's free plan covers 1,000 update users a month.
