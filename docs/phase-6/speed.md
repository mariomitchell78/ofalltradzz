# Phase 6 launch slice 4: speed

Measured on the local Postgres used by the test suite, with one provider holding 8,000 appointments across 300 clients over about 4.5 years (a busy provider's whole history), and in Node for the on-phone math.

## What was wrong

1. **Lists stopped at 1,000 rows without saying so.** The hosted API returns at most 1,000 rows per request. The appointment list was sorted oldest first, so a provider with more than 1,000 appointments would have lost their *newest and upcoming* ones from Today, Calendar and Studio. The client list (imports allow 2,000) and the Discover price lookup had the same limit. Rated **high**; nobody in the pilot is near it yet.
2. **Every appointment ever was downloaded** on each refresh: about 1 MB of row data at 8,000 appointments, and roughly three times that as JSON.
3. **41 foreign key columns had no index.** Deleting an account sets or clears these columns, which meant whole-table scans, and some sit in access checks (for example `provider_clients.client_id`).

## What changed

| Change | Where |
| --- | --- |
| Long lists are read page by page, 1,000 at a time, so nothing is cut off | `apps/mobile/src/lib/paging.ts`, used for appointments, the client list and client extras |
| Appointment lists load the last 18 months (550 days) plus everything ahead | `bookingApi.list` |
| Lifetime totals per client (visits, no-shows, first visit, last visit) come from one database function, so totals stay right with the shorter list | `provider_client_stats()`, `lib/client-stats.ts` |
| "New client" on Today and Studio uses the first visit from the database | `dashboardStats(..., knownFirstSeen)` |
| Discover asks only for the services of the providers it shows | `bookingApi.directory` |
| Indexes on all 41 foreign key columns, with a test that fails if a new one is missing | migration `20261217000200_speed`, pgTAP 18 |
| A client profile says when older visits are counted but not listed | `clients/[id]` |

## Numbers

| Measure | Before | After |
| --- | --- | --- |
| Appointment rows sent to the phone (8,000 history) | 1,000 (cut off) | 2,639 (complete for 18 months) |
| Row data for those | about 1,063 kB if all were sent | about 350 kB |
| Database time, list query | 3.0 ms | 1.2 ms |
| Database time, lifetime totals for 300 clients | n/a | 2.7 ms |
| On-phone dashboard math, 8,000 appointments (Node) | 4.9 ms | same (it was never the problem) |
| On-phone earnings math, 8,000 appointments (Node) | 5.2 ms | same |

Phones run JavaScript several times slower than Node, so the on-phone math is still well under 50 ms. That is why earnings stay on the phone: the six-month window they use is always inside the loaded list. Moving them to the database would add a request without a visible gain.

## Targets for the pilot

- Today, Calendar and Studio show data within 1 second on 4G for a provider with 2 years of history.
- No list in the app is cut off by the 1,000-row limit.
- Every foreign key is indexed (enforced by pgTAP 18).

The first is measured on the phone during the phone checklist. The other two are enforced by code and tests.
