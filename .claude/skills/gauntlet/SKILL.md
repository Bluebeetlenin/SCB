---
name: gauntlet
description: Full checkup of SoCloudyBro (SCB). Tests and error-checks everything built in the site: every automatic check, a click-through of every screen, direct tests of each feature (chats, calls, LiveKit meetings, games, Cloudy, admin and more), phone and desktop, several languages, and the live LiveKit setup. Use when asked to check, test, audit or verify the site or product, or before declaring a change done.
---

# /gauntlet — test and error-check everything, leave nothing out

Read-only. Never touch live Firebase data. Never flip flags, merge, or deploy. Never print a token, key or password. Fix what you find only if the user asked for fixes; otherwise report.

**One command runs every automatic layer:** `node scripts/gauntlet.js [--quick] [--no-live] [--no-remote]` (full-check, coverage, click sweeps, feature walkthrough, languages, axe, cross-engine video, visual diff vs `scb/main`, live site, live exposure check, real LiveKit and the logged-in live check on GitHub's runner). Layer 1 also runs two offline guards: `exposure.test.js` (every non-website file is in `.vercelignore`) and `secret-scan.test.js` (no keys or tokens in tracked files). Logs go to a temp folder; it prints one table, never counts SKIP as a pass. Install first: `npm i --no-save axe-core@4`; for WebKit/Firefox set `SCB_PW_BROWSERS=<folder>`. Run it in the background and wait. Then do the manual reading below.

Argument: `quick` = layer 1 quick set only. `meetings` = layer 4 only. `live` = layers 4b and 6 only. Default = every layer.
Long commands (full check ~5 min): run them in the background writing to a file in the scratchpad, and wait for them to finish. Do not start a second copy.

## Layer 1 — automatic (always run)
```bash
node scripts/full-check.js
```
Covers: JS syntax everywhere; every asset referenced and `?v=` stamps current; every js/css file loaded; duplicate IDs; CLAUDE.md rules (no dynamic `onclick=`, every `.on()` has an error callback, no money features); every `data-act` has a handler and every dialog that is opened exists; translation files valid; CSP hashes; page loads with required globals; every `scripts/local-test/*.test.js` (including the click sweep, meetings, features, features-logic); every `worker/test/*.mjs`.
Any FAIL: find the root cause. A flake is not a cause. Re-run once at most, and say so.
A failing test can be the test's fault (fake data in the wrong shape): check the app code before calling it an app bug, and say which it was.

## Layer 2 — what has no direct test
```bash
node scripts/feature-coverage.js --gaps
```
Lists every `js/` file with no test naming any of its functions. For each file listed, read it, then test its behaviour in Layer 5, or write a direct test (copy `scripts/local-test/features-logic.test.js`, shared login helper `app-helper.js`). Report the percentage and which files stay untested.

## Layer 3 — click everything
```bash
node scripts/local-test/ui-crawl.test.js            # desktop
node scripts/local-test/ui-crawl.test.js --mobile   # phone
```
Logs in on the fake backend and clicks every visible control on home, a 1:1 chat and a group, and inside every dialog they open. Reports which control caused an uncaught error, unhandled rejection or CSP violation. It skips controls that end the session or wipe data. Add `--verbose` to see each failing control.

## Layer 3b — database rules (emulator, fake data)
Also part of Layer 1: every `scripts/local-test/rules-*.test.js`, including `rules-candidate-friends.test.js` (friends private to two people, meeting codes cannot be listed). SKIP (no emulator jar) is not a pass. A candidate file is not live until the owner pastes it: say which is live.

## Layer 4 — meetings and LiveKit
Local, no network (also part of Layer 1): `node scripts/local-test/meetings.test.js` — LiveKit join, token request, publish, participants in and out, limits (40 LiveKit, 6 mesh), fallback to the mesh when the proxy or room fails, a full room is refused (never dropped into a separate mesh room), dropped connection, quick rejoin, double click, hostile names.
### Layer 4b — the real LiveKit service (needs network)
```bash
node scripts/local-test/livekit-live.js
```
Token proxy (room-scoped, join-only, lifetime, bad names refused, CORS), live CSP and SDK pinning, then two fake browsers join one throwaway room on the real LiveKit cloud and see each other's audio and video. It uses about a minute of LiveKit time and touches no accounts or Firebase.
In the Claude cloud sandbox the egress proxy blocks LiveKit's media ports (7881/UDP): the last part then prints WARN "NOT VERIFIED". Say so plainly; never call meetings verified end to end. To verify: run the GitHub workflow "LiveKit check" (Actions, Run workflow) or run the command on a normal machine.
Also try (manual, two real devices): start a meeting from a group, join by code and by call link, camera/mic toggles, screen share, in-call chat, leave and rejoin, a participant dropping, the 7th person on the mesh path.

## Layer 5 — the real app in a browser (default)
Use Playwright (pre-installed) with `scripts/local-test/serve.js`, `fake-firebase.js` and `app-helper.js`. Write scripts in the scratchpad, not the repo. Collect for every step: `console.error`, `pageerror`, failed requests, CSP violations ("violates"), and any element that overflows the viewport. Run each pass at desktop 1280x800 and phone 390x844 (touch).
Go through every feature area and look at the screen, not only at errors:
1. **Start**: landing page, cold load, leaves the splash, no errors; Sign in vs Get started open the right tab.
2. **Accounts**: sign up (adult, teen, child), log in, wrong password, lockout after 5, 2FA (authenticator + backup codes), email add/verify, security questions, passkeys, devices, parent email, age bans, log out.
3. **Chats**: DM, group, channels, server; send, edit, delete, reply, react, forward, pin, copy, disappearing and self-destruct messages, attachments, GIFs, voice messages, polls, events (+ calendar file), search, note to self, drafts, unread counts, message requests stay hidden until accepted, locked chats, archive, favourites, mute.
4. **Calls**: 1:1 voice and video, ringing, hang up, call links (`#call=CODE`), voice channels, group video calls and streams from DM and group headers (30 limit, join card, watch-only viewer, resize camera and chat) (`live-rooms.test.js`).
5. **Meetings**: lobby, create, join by code, grid, count, chat, mute/camera, screen share, leave (see Layer 4).
6. **Social**: profiles, hover card (once, closes on leave), bio, badges, groups (roles, invites, banners, members), friends/contacts (request, accept, remove, birthday banners friends only) (`friends-occasions.test.js`), holiday looks on each listed date, animated emoji and their off switch.
7. **Family and safety**: Family & Parental Controls, parent approval, reports, blocks, shadow mute, moderation.
8. **Privacy**: consent, privacy policy, data export and delete, encryption key change banner.
9. **Cloudy assistant**: open, typed and voice commands, wake word, never acts on a guessed person.
10. **Games**: start a game in a chat, join, play to a win and a draw.
11. **Dashboard and widgets**: every widget paints, weather, birthdays, banners dismiss.
12. **Notifications**: toasts, sounds, push permission prompt, site-update banner.
13. **Settings**: theme dark/light, language, wallpaper, accessibility, every settings screen opens.
14. **Admin** (owner and non-owner): every tab opens, Errors tab paints at once, Testing tab, feedback, bans, users.
15. **Modals**: `node scripts/local-test/modal-shots.js <scratch dir> both dark`, then `light`. Read the screenshots for overlap, clipping, unreadable text, stacked dialogs.
16. **Keyboard**: Tab order, focus trap and restore in modals, Escape closes only the top modal.
17. **Languages**: English plus at least `es`, `ar` (RTL), `ur` (RTL), `zh`, `hi`, `de`, `ru` (long text). Check direction, untranslated gaps, overflow.
18. **Phones**: `node scripts/local-test/screens.js <dir> dark` and `light`, look at `contact-sheet.png`.
19. **Slow and offline**: throttle, go offline and back, check banners and no frozen state.

## Layer 6 — live site (only if the user says so)
```bash
node scripts/local-test/live-check.js        # logged out, read-only, no account needed
node scripts/local-test/exposure-live.js     # GET only: internal docs, rules JSON, worker source, .git, .env must NOT be served
```
With an account the user gave (password only via an inline env var, never printed or written): `node scripts/local-test/live-login-check.js`. Check: leaves splash, `.info/connected` is true, no `violates` errors, a chat opens, Admin opens. Compare the live CSP header with `vercel.json`. Worker `GET /health` (version, no secrets).

## Layer 7 — read the code for what tests can't see
Skim recent diffs (`git log -20`) for: files loaded in the wrong order, names used before definition, new `.on()` without error callback, `innerHTML` with unescaped user text, secrets in the repo, new network hosts missing from the CSP, errors that are caught and swallowed so the user is never told (like a "meeting is full" falling back silently). Also: every saved or cached result (what identifies it, can two things share it, can it go out of date) and every repeating timer or service call (does it need to run that often, or with the tab hidden).

### Questions for the read (things that "work" but are wrong)
`guards.test.js` (Layer 1) catches new timers, calls without a time limit, listeners left on, flags never removed and a missing What's New line. It cannot judge these; ask them of every changed feature and say which you checked:
1. **Undo:** every block, ban, lock, limit or "don't show again": can it be lifted, and does the device notice?
2. **Saved results:** what identifies it, can two things share it, can it go out of date?
3. **Repeats:** how often, with the tab hidden, offline, and on a second tab or device?
4. **Halfway:** if step 2 of 3 fails (sign-up, delete, payment-free transfer of data), what is left and can the person retry?
5. **Twice:** double tap, back button, reload in the middle.
6. **Old data:** accounts and records made before this change, with fields missing.
7. **Time:** another time zone, midnight, a birthday, a wrong phone clock.
8. **Full or refused:** storage full, private window, permission denied, quota or rate limit reached.
9. **Message truth:** does the error say what actually happened and what to do next?
10. **Both sides:** is a button hidden only, or does the server refuse it too?
11. **Docs:** do CLAUDE.md, the privacy page and help text still match?
12. **Where it runs:** a source that answers this machine can refuse the server (the App Store gave the Worker 403 while every test passed). Check what the live server holds, in its current shape, not only that something is there.

## Layer 7b — question it (required, every run)
Passing conditions and thresholds is not the answer. For every feature changed (and every feature in scope on a full run), stop and reason as a sceptical user, then write it down:
1. **What is this for?** One sentence, in the person's words. Does it actually do that, or only something that looks like it?
2. **What am I assuming?** Name the assumptions ("a name identifies a file", "the phone and the server agree"). Try to break each one.
3. **Who does this hurt when it is wrong?** An innocent person blocked, a shared phone or network, a slow connection, a child, a new or very old account.
4. **What did I not look at, and why?** Say it instead of letting PASS imply it.
5. **Would I defend this to the owner?** If you hesitate, say what bothers you, even when every test passes.
Then add your own questions for this feature; the lists here are a start, not the limit. Show evidence for each answer (a test run, a file and line, a screenshot). No evidence means "not checked", never "fine". A doubt goes in the report as a doubt, with what would settle it.

## Layer 8 — automatic extras (no person needed)
```bash
node scripts/remote-check.js livekit-check.yml     # real LiveKit media on GitHub's runner
node scripts/local-test/notifications-sw.test.js    # service worker click + sendNotif (also in Layer 1)
PLAYWRIGHT_BROWSERS_PATH=<dir> node scripts/local-test/cross-video.js   # meeting tiles play in Chromium, WebKit, Firefox
node scripts/local-test/lang-sweep.js [--quick]     # every language x phone/desktop x all dialogs: scroll, overflow, RTL
AXE=<axe.min.js> node scripts/local-test/a11y-sweep.js [--quick]   # contrast, labels; baseline a11y-baseline.json
```
WebKit/Firefox install: `PLAYWRIGHT_BROWSERS_PATH=<separate dir> npx playwright install webkit firefox` (never over `/opt/pw-browsers`). axe: `npm i --no-save axe-core@4`.
The Cross-browser workflow runs cross-video, lang-sweep --quick and a11y-sweep --quick on every PR.

## Layer 9 — real mobile browsers (manual workflow, costs minutes)
`node scripts/remote-check.js real-devices.yml` runs Android Chrome (emulator with a virtual camera, checks a camera stream plays) and iOS Safari (Simulator, no camera) on GitHub's machines against `scb/main`. Private repo: macOS minutes count 10x, so run it before releases, not every time. A FAIL on the Android camera step is a real finding; the emulator is not a physical phone.

## Layer 10 — visual diff
`scripts/local-test/visual-diff.js <baseRoot> <headRoot> <out>` renders the same screens from `scb/main` and the working tree and lists CHANGED screens. Read each `diff-*.png`: a change you meant is fine, anything else is a regression. It runs on every PR in the Cross-browser workflow (artifact `visual-diff`).

## Layers 11 to 20 — extra layers (`scripts/gauntlet-layers/`)
`gauntlet.js` runs them; each also runs alone with `node scripts/gauntlet-layers/<file>`. They are not in the full check, so it stays fast.

| Layer | File | What it checks |
|---|---|---|
| 11 | `two-users.js` | two browsers: messages, reactions and game moves reach the other side |
| 12 | `failures.js` | refused saves and full storage |
| 13 | `old-data.js` | old or broken chat records still draw |
| 14 | `long-session.js` | timers, listeners, page elements and memory over 200 chat switches |
| 15 | `speed.js` | page weight against `speed-baseline.json` (`--update` after an accepted change), load time |
| 16 | `monkey.js` | random clicks and typing; `monkey.js <seed>` repeats a run |
| 17 | `clock.js` | time zones, new year, leap day, a wrong phone clock |
| 18 | `worker-attacks.mjs` | bad input on every Worker route, offline |
| 19 | `upgrade.js` | data stored by `scb/main` still works in this version |
| 20 | `engines-app.js` | signed-in screens in Firefox and WebKit (needs `SCB_PW_BROWSERS`) |
| 21 | `game-sources.mjs` | network: all game news sources answer and parse with the Worker's own code; how many games the live server has news for (`--no-live` skips it) |

Game news also needs a look no script here can do (no Cloudflare access): the timer's runs in the last hour (Cloudflare GraphQL `workersInvocationsScheduled`), any not `success`, and CPU near the free plan's 10 ms. Alerts need a real device: follow a game, leave the app in a background tab.

In a full run, `gauntlet.js` no longer repeats the desktop click sweep or the walkthrough: step 1 already runs both.

## What can never be checked in the cloud (say so every time)
Real Google sign-in, real email delivery, real iPhone camera hardware, a physical phone, database-rules rollout (needs the owner's "do it"). Covered automatically now: real LiveKit media and the logged-in live check (GitHub runner), Android Chrome camera (Layer 9), languages, accessibility, visual diff, every feature area (Layer 5 walkthrough).

## Security vulnerability check (every run)
`node scripts/local-test/security-scan.test.js` (also in full-check, and its own row in `gauntlet.js`): headers and CSP, risky code, unpinned outside scripts, hostile text drawn in the app, and attacks on the published database rules (fake data, emulator). WARN lines are known gaps: list them in the report, never call them fixed. FAIL is a new hole: report it plainly, do not explore it further. Publishing newer rules: change `LIVE` in that file. It does not cover the Workers (see `worker/test/`), live infrastructure or a penetration test.

## Report (short, no filler)
1. One line: PASS or N problems, and which layers ran.
2. A table: problem · where (file:line or screen) · how to reproduce · severity · app bug or test bug.
3. Coverage: % of functions named in a test, files with none.
4. What was NOT checked and why.
5. If fixes were requested: fix each, re-run the failing check, show it passing, then commit.
6. **My doubts** (from Layer 7b): what bothers me, what I assumed, what would settle it. "None" needs a reason.
Never say "everything works" unless every layer you ran passed and you list what was not checked.
