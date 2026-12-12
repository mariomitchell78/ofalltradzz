# Phase 6 launch slice 3: test plan

What we test, where it runs, and what only a person on a phone can check.

## Layers

| Layer | What it proves | Where | Size today |
| --- | --- | --- | --- |
| Database tests (pgTAP) | Every access rule: who can read and change what, limits, staff MFA, exports, indexes | CI on every PR, plus the Supabase local stack job | 517 tests in 19 files |
| Unit tests (Vitest, node test) | Shared schemas, record field logic, push sender | CI | part of turbo `test` |
| Typecheck and lint | Types across mobile, admin, web and packages, with typed routes | CI | 17 turbo tasks |
| Browser tests (Playwright, demo mode) | Real user flows on the web build of the app | CI on every PR | 15 scripts, 54 of 55 screens reached |
| Booking web page test | The public `/p/<name>` page | CI | 1 script |
| Secret scan | No secret key in any client bundle | CI | every bundle |
| Security scanners | Semgrep and dependency audit | CI | see `../security.md` |
| Phone checklist | What a browser can't show: camera, photos, Maps, push, Expo Go, the live backend | Rio, on an iPhone with Expo Go | `phone-checklist.md` |

## Screen coverage

CI now records every screen the browser tests open and prints the list of screens no test reached (`apps/mobile/e2e/route-coverage.cjs`). Today the only screen not reached is `journey/capture`, the live camera, which a browser can't run. It is on the phone checklist.

New this slice: `auth.web.cjs` covers sign-up checks (empty form, short password, unticked terms) and the role choice.

## Live backend

The browser tests run in demo mode. The live backend's rules are covered by the database tests, which run against the same migrations that are applied to the hosted test project. A person still has to try the live flows once on a phone, because demo mode and the live backend use different code paths in `apps/mobile/src/lib`. That is part 2 of the phone checklist.

## When something fails

1. Log it in `defects.md` with steps, the build (Home shows the version), and the severity.
2. Severity: **critical** loses or leaks data, or blocks sign-in or booking. **High** breaks a main flow with no workaround. **Medium** has a workaround. **Low** is cosmetic.
3. Critical and high block the pilot. Each fix comes with a test that would have caught it.
