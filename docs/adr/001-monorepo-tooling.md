# ADR-001: pnpm workspaces + Turborepo monorepo

- Status: Accepted (Phase 0 baseline, approved 2026-12-11)
- Context: Mobile, web and admin share tokens, schemas and the API client. Separate repos would duplicate them.
- Decision: One repository using pnpm workspaces (isolated installs, supported by Expo since SDK 54) and Turborepo for cached task graphs. The prototype stays at the repo root so its GitHub Pages URL keeps working.
- Consequences: One lockfile and one CI. Expo needs no Metro monorepo config on SDK 52+. Nx was rejected as heavier than needed.
