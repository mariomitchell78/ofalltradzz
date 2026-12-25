# Web smoke tests for demo mode

End-to-end checks against the web build in demo mode. CI runs all of them on every PR (job "Demo-mode smoke tests") and prints which screens no test reached.

```sh
cd apps/mobile
npx expo export --platform web --output-dir /tmp/webexp
node e2e/serve.cjs /tmp/webexp &   # serves on http://localhost:8123
mkdir -p e2e-shots
for t in auth record share journey notes invites booking messaging provider-tools growth testing-kit reputation visit before-after campaign consent; do
  node -r ./e2e/route-hook.cjs "e2e/$t.web.cjs"
done
node e2e/route-coverage.cjs   # screens reached, and the ones no test opened
```

`journey/capture` (the live camera) can't run in a browser. It is on the phone checklist in `docs/phase-6/qa/phone-checklist.md`.
