# Local test harness

Runs the real app in headless Chromium against an in-memory fake of Firebase. No network, no real data.

```bash
node scripts/local-test/audit-reads.js
```

It seeds three accounts and two chats, signs in as one user, and prints which database paths the client reads and what it can see. Before the database rules plan (`DATABASE_RULES_PLAN.md`) is done it shows the user downloading everyone's `totpSecret` and every chat.

Other tests: `node scripts/local-test/integration.test.js` (real app against the real Worker code), `node scripts/local-test/passkeys.test.js` (passkeys), `node scripts/local-test/devices.test.js` (device lists), `node scripts/local-test/parent-email.test.js` (parent email), `node scripts/local-test/mass-report-client.test.js` (mass reports), `node scripts/local-test/face-data-cleanup.test.js` (owner face-data tool), `node scripts/local-test/blacklist-client.test.js` (underage blacklist), `node scripts/local-test/invite-index.test.js` (invite codes), `node scripts/local-test/convo-index.test.js` (chat index) and `node scripts/local-test/two-factor-client.test.js` (what the app sends for 2FA). The Worker has its own: `node worker/test/two-factor.test.mjs`.

Console snippets for the live site (paste into the browser console while logged in): `scripts/console/health-check.js` (read-only check of sign-in, chats, shared-list exposure and the Worker routes) and `scripts/console/set-flag.js` (owner only, flips a feature flag).

Design tool: `node scripts/local-test/modal-shots.js <outDir> [desktop|mobile|both] [light|dark]` screenshots every modal in the app so a restyle can be compared before and after. It changes nothing.

Everything at once: `node scripts/full-check.js` (add `--quick` for the three main suites). It runs every check and test above plus static rules, and exits 1 on any failure. The `/scb-checkup` skill adds browser passes on top. `node scripts/local-test/smoke.test.js` checks the page loads, key globals exist and nothing errors, on desktop and mobile.

## Device emulator
`node scripts/local-test/screens.js [outDir] [dark|light] [filter]` loads the real app at the true size, pixel ratio, touch and user agent of 8 real phones/tablets (Playwright device list) and 3 desktop sizes. It screenshots landing, home, chat and a dialog for each, reports page errors, sideways scroll, content past the screen edge and touch targets under 32px, and writes `contact-sheet.png` (all devices at one scale, so proportions are true). Flags: `--lang=de` (any language; `ar`/`ur` are right-to-left) and `--stress` (long names, 40-member group, unbroken long words, emoji, RTL text). On touch devices it also opens the composer with an on-screen keyboard (viewport shrunk to 55%) and fails if the composer or header gets pushed off screen. Exit 1 on errors or sideways scroll.

## Live site check (read-only, no account)
`node scripts/local-test/live-check.js [outDir] [--url=https://...]` loads the REAL deployed site on 6 phone/tablet/desktop sizes, logged out. It checks that the live build matches this repo (`?v=` stamps), the live CSP header equals `vercel.json`, the page leaves the splash, no script errors or CSP violations, no sideways scroll, and that the sign-in card is centred with the app hidden behind it. It never writes: every non-GET request is refused and live database connections are closed. Run it after every deploy. Known warning: Firebase Auth's `apis.google.com/js/api.js` is blocked by the CSP on phones/tablets.

`SCB_NUMBER=<number> SCB_PW=<password> node scripts/local-test/live-login-check.js [outDir]` signs in to the live site with a test account (iPhone 14 and laptop) and checks `.info/connected`, no CSP violations, a chat opens, Settings opens, and the Child/Linked Family dialogs differ. It sends no messages and changes no settings. Pass the password only as an inline env var; it is never printed or saved.

## Other browsers (Firefox, WebKit = Safari's engine)
Not installed by default. Once per container (about 2 minutes, needs root):
```bash
mkdir -p /tmp/pwx && cd /tmp/pwx
PLAYWRIGHT_BROWSERS_PATH=/tmp/pwx/browsers npx playwright install firefox webkit
PLAYWRIGHT_BROWSERS_PATH=/tmp/pwx/browsers npx playwright install-deps webkit
```
Then, from the repo: `PLAYWRIGHT_BROWSERS_PATH=/tmp/pwx/browsers node scripts/local-test/engines.js <outDir>` loads the app in each engine at phone and desktop size (errors, splash, centred sign-up card, no sideways scroll). Chromium shows as skipped there because the custom path hides the pre-installed one; run the normal tests for Chromium. WebKit here is close to Safari but is not real iOS.

## Database rules (emulator)
`node scripts/local-test/rules.test.js [--current|--strict]` starts the Firebase database emulator (needs Java and `~/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar`; skips if missing), loads `SCB_CANONICAL_RULES` from `js/admin/tools.js`, applies the step-3 draft from `PRIVATE-NOTES.md` and checks who can read and write what, using unsigned test tokens (needs `user_id`, `sub`, `uid`, `number` and `firebase.sign_in_provider`). Default = the draft as written; `--current` = today's rules; `--strict` = the draft with the node-level `conversations` `.write` removed (this closes the "any session can write any chat" hole, and the app's per-chat `update()` save still works). No real data is touched. Publishing rules is still the owner's decision.

## Feature tests, click sweep and LiveKit
- `node scripts/local-test/meetings.test.js` — meetings on a stand-in LiveKit SDK: join, token request, publish, people in and out, limits, mesh fallback, full room, dropped connection, rejoin. No network.
- `node scripts/local-test/ui-crawl.test.js [--mobile] [--verbose]` — clicks every visible control on home, a 1:1 chat, a group and inside the dialogs they open; reports errors and which control caused them.
- `node scripts/local-test/features.test.js` and `features-logic.test.js` — call links, search, note to self, events and calendar files, games, Cloudy name matching, channels. They use `app-helper.js` (signed-in app on the fake backend).
- `node scripts/feature-coverage.js [--gaps]` — which `js/` files have tests naming their functions.
- `node scripts/local-test/livekit-live.js` — the REAL LiveKit service (token proxy, CSP, two fake browsers in a throwaway room). Needs network; in the Claude cloud sandbox the media part is "NOT VERIFIED" (blocked ports). The manual GitHub workflow "LiveKit check" runs it from a normal network with `LIVEKIT_STRICT=1`.
