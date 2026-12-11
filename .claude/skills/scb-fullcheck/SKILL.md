---
name: scb-fullcheck
description: Full error check and test of SoCloudyBro. Runs every automatic check, then drives the real app in a browser on desktop and mobile, in several languages, and reports every problem. Use when asked to check, test, audit or verify the site or product, or before declaring a change done.
---

# /scb-fullcheck — check everything, leave nothing out

Read-only. Never touch live Firebase data. Never flip flags, merge, or deploy. Fix what you find only if the user asked for fixes; otherwise report.
Argument `quick` = layer 1 only, quick test set. Default = all layers.

## Layer 1 — automatic (always run)
```bash
node scripts/full-check.js
```
Covers: JS syntax everywhere, every asset referenced and `?v=` stamps current, every js/css file loaded, duplicate IDs, CLAUDE.md rules (no dynamic `onclick=`, every `.on()` has an error callback, no money features), translation files valid with matching placeholders, CSP hashes, page loads with required globals, every `scripts/local-test/*.test.js`, every `worker/test/*.mjs`.
Any FAIL: find the root cause. A flake is not a cause. Re-run once at most, and say so.

## Layer 2 — the real app in a browser (default)
Use Playwright (pre-installed, `require('playwright')`) with `scripts/local-test/serve.js` and `fake-firebase.js`. Write scripts in the scratchpad, not the repo. Collect for every step: `console.error`, `pageerror`, failed requests, CSP violations ("violates"), and any element that overflows the viewport.

**Known selectors and function names (verified Dec 2026):**
- Splash element: `#scb-splash` (not `#splash-screen`)
- Settings opener: `showSettings()` (not `openSettings()`)
- Banner stack: `#top-banner-stack` — created dynamically by JS, not in static HTML; test after triggering a banner
- Required globals to check: `renderSidebar`, `openChat`, `sendMsg`, `showToast`, `openModal`, `closeModal`, `enc`, `dec`, `hashPasswordV2`, `showSettings`, `openUserProfile`, `showUserHoverCard`

**CryptoJS:** serve.js blocks all external hosts. `enc()`/`dec()` fall back to plaintext if CryptoJS is not stubbed. For Layer 5 (encryption roundtrip), download CryptoJS 4.2.0 from cdnjs.cloudflare.com to your scratchpad and pass it as a stub: `'crypto-js': fs.readFileSync('.../crypto-js.min.js','utf8')`.

Run each pass at desktop 1280x800 and mobile 390x844 (touch):
1. Cold load, logged out: `#scb-splash` visible, no errors.
2. Sign up / log in / log out / wrong password / lockout banner.
3. Every modal: `node scripts/local-test/modal-shots.js <scratch dir> both dark`, then again with `light`. Read the screenshots. Look for overlap, clipping, unreadable text, stacked dialogs.
4. Chat: open DM, send, edit, delete, reply, react, attach, search, note-to-self, group create, member list, unread counts, message requests stay hidden until accepted.
5. Hover a name (header, group sender, quoted name): card at the pointer, once, closes on leave. Click header name: exactly one dialog.
6. Calls UI: start, end, call links.
7. Settings (`showSettings()`), profile, privacy, consent, parent email, devices, passkeys, 2FA screens.
8. Admin (owner and non-owner): every tab opens, Errors tab paints at once, section search box not overlapping.
9. Keyboard: Tab order, focus trap and focus restore in modals, Escape closes the top modal only.
10. Languages: English plus at least `es`, `ar` (RTL), `ur` (RTL), `zh`, `hi`. Check layout, direction, untranslated gaps, text overflow.
11. Slow and offline: throttle network, go offline and back, check banners and no frozen state.

## Layer 3 — live site
**Always run, read-only, no account needed:** `node scripts/local-test/live-check.js <scratch dir>`. It never writes (non-GET requests are refused, websockets closed). It checks the live build matches the repo, live CSP equals `vercel.json`, the splash clears, no errors or CSP violations, no sideways scroll and the sign-in card on 6 device sizes. Report its result; the known Firebase `api.js` CSP warning is expected.
If the user gave a test account: `SCB_NUMBER=… SCB_PW=… node scripts/local-test/live-login-check.js <scratch dir>` (inline env vars only).

**Logged-in part, only if the user says so:**
Log in with the test account the user gave, password only via an env var, never printed or written down. Check: page leaves splash, `firebase.database().ref('.info/connected')` is true, no `violates` errors, a chat opens, Admin opens. Compare the live CSP header with `vercel.json`.

## Layer 4 — read the code for what tests can't see
Skim recent diffs (`git log -20`, `git diff origin/scb/main`) for: files loaded in the wrong order, names used before definition, new `.on()` without error callback, `innerHTML` with unescaped user text, secrets in the repo, new network hosts missing from the CSP.

## Layer 5 — encryption roundtrip
Using fake-firebase or a scratchpad script, call `enc(str)` on a known plaintext, store the result, retrieve it, call `dec()`, and assert the output matches exactly. Test: empty string, unicode (emoji, Arabic, Chinese), a string containing the delimiter character. Any mismatch is a critical bug — report immediately and do not mark the run as passing.

## Layer 6 — Firebase listener cleanup
After each major navigation (open DM → go back → open another DM, open group → leave → open settings), count active `.on()` listeners via the fake-firebase stub or by patching `firebase.database.prototype.on` to track calls vs `.off()` calls. Flag any listener that was registered but never detached. A leaked listener means stale data, duplicate events, and Firebase billing at scale.

**Static analysis note:** Count `.on('value'|'child_added'|...)` vs `.off(` per file, but watch for false positives:
- Lines starting with `//` or inside comments count as false positives — skip them
- `lkRoom.on(LK.RoomEvent.*)` in `safety/family-meetings.js` are LiveKit events, not Firebase — exclude them
- Intentional persistent listeners (e.g. admin version watcher in `admin/panel.js`) are not bugs — note them as "intentional persistent"
- Cleanup via `.forEach(r => r.ref.off(...))` in a teardown array counts as matching `.off()` calls for all listeners registered into that array

## Report (short, no filler)
1. One line: PASS or N problems.
2. A table: problem · where (file:line or screen) · how to reproduce · severity.
3. What was NOT checked and why (offline, no test account, not asked).
4. If fixes were requested: fix each, re-run the failing check, show it passing, then commit.
Never say "everything works" unless every layer you ran passed. Say which layers ran.
