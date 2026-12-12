# Web smoke tests for demo mode

Quick end-to-end checks against the web build in demo mode. They are not run in CI yet.

```sh
cd apps/mobile
npx expo export --platform web --output-dir /tmp/webexp
node e2e/serve.cjs /tmp/webexp &   # serves on http://localhost:8123
mkdir -p e2e-shots && node e2e/record.web.cjs && node e2e/share.web.cjs && node e2e/journey.web.cjs && node e2e/notes.web.cjs && node e2e/invites.web.cjs
```
