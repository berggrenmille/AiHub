# Contributing to Kontor

Start with Node 22.13+ and `npm ci`. Use `npm run demo` for a fresh office or `npm run dev:fake` for persistent local development. Use only invented data in tests, screenshots and issues.

Keep view definitions and validation in `packages/views`, execution and access checks in `packages/core`, HTTP handling in `packages/server` and UI in `apps/web`. Add a regression test that fails before the fix. For new actions cover stale records, repeated clicks, missing permissions and recovery.

Before opening a pull request run

```sh
npm run typecheck
npm test
npm run build
npm run build:main -w @aihub/desktop
npx playwright install chromium
npm run test:browser
```

Include the reproduction, expected outcome and checks you ran. For UI work include laptop and phone screenshots. Keep credentials, live service data, logs and local databases out of the change. Submit security findings privately as described in [SECURITY.md](SECURITY.md).
