# ADR-002: One role-based mobile app for clients and providers

- Status: Accepted (Phase 0 baseline)
- Decision: A single Expo app. After sign-in the person's roles decide the navigation: client tabs (Home, Discover, My Beauty, Visits, Inbox) or provider tabs under `/pro` (Today, Clients, Calendar, Inbox, Studio). A person may hold both roles.
- Why: Half the build, review and release effort; many providers are also clients.
- Revisit: If provider tools grow enough to hurt client app size or store positioning (Phase 7).
