# Local test harness

Runs the real app in headless Chromium against an in-memory fake of Firebase. No network, no real data.

```bash
node scripts/local-test/audit-reads.js
```

It seeds three accounts and two chats, signs in as one user, and prints which database paths the client reads and what it can see. Before the database rules plan (`DATABASE_RULES_PLAN.md`) is done it shows the user downloading everyone's `totpSecret` and every chat.

Other tests: `node scripts/local-test/integration.test.js` (real app against the real Worker code), `node scripts/local-test/passkeys.test.js` (passkeys), `node scripts/local-test/devices.test.js` (device lists), `node scripts/local-test/parent-email.test.js` (parent email), `node scripts/local-test/mass-report-client.test.js` (mass reports), `node scripts/local-test/face-data-cleanup.test.js` (owner face-data tool), `node scripts/local-test/blacklist-client.test.js` (underage blacklist), `node scripts/local-test/invite-index.test.js` (invite codes), `node scripts/local-test/convo-index.test.js` (chat index) and `node scripts/local-test/two-factor-client.test.js` (what the app sends for 2FA). The Worker has its own: `node worker/test/two-factor.test.mjs`.

Console snippets for the live site (paste into the browser console while logged in): `scripts/console/health-check.js` (read-only check of sign-in, chats, shared-list exposure and the Worker routes) and `scripts/console/set-flag.js` (owner only, flips a feature flag).

Design tool: `node scripts/local-test/modal-shots.js <outDir> [desktop|mobile|both] [light|dark]` screenshots every modal in the app so a restyle can be compared before and after. It changes nothing.

Everything at once: `node scripts/full-check.js` (add `--quick` for the three main suites). It runs every check and test above plus static rules, and exits 1 on any failure. The `/scb-fullcheck` skill adds browser passes on top. `node scripts/local-test/smoke.test.js` checks the page loads, key globals exist and nothing errors, on desktop and mobile.
