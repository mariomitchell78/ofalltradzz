# Live tests: the real app on the real test backend

These drive the QA web build against the hosted Supabase **test** project: real sign-in, real database rules, no demo mode. `.github/workflows/live-e2e.yml` runs them on every pull request that changes the app or database, and `qa-web.yml` runs them against the QA site after each deploy.

Each run makes its own throwaway accounts (`e2e-<run>-*`) and deletes them at the end. The standing `qa-*` accounts, and everything testers did with them, are never touched. The runner refuses to start with any other accounts.

## Add a test

Add `something.spec.cjs` here. It exports `async (kit) => {}` and needs no registration:

| Kit | What it gives you |
| --- | --- |
| `step(name, fn)` | A named step. A failure prints the page text and saves a screenshot |
| `enter('client1')` | A new browser context signed in as `client1`, `client2`, `provider1` or `provider2` |
| `api('client1')` | A signed-in supabase-js client, to check what the database holds or refuses |
| `tag` | Name prefix of this run's businesses and services: `` `${tag} Loc Studio` ``, `` `${tag} Retwist` `` |
| `dayLabel(n)`, `timeChip` | Find a day `n` days ahead, and a time, on the booking page |

Specs run in name order and share the accounts (`zz-phase-2` runs last, because it deletes two of them), so don't count on an empty calendar.

If a spec needs a new migration, apply it to the test project first (Actions > Supabase migrations).
