# ADR-004: Separate admin app

- Status: Accepted (Phase 0 baseline)
- Decision: `apps/admin` is its own Next.js deploy on its own domain. Its proxy requires a session, MFA (AAL2) and a staff role before any page renders; RLS still enforces every read and write. Admins have no blanket access to beauty records.
- Consequences: Smaller blast radius, no admin code in the public web bundle. Some UI components are duplicated with `apps/web` until a shared web UI package is extracted (tracked as tech debt).
