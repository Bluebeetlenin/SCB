# SoCloudyBro — Claude context

**Keep this file current.** If you learn something a future session should know — a bug fix, a new pattern, a gotcha, a changed file structure — add it here before you push. This file is the team memory.

Chat app. Markup in **`SoCloudyBro.html`**; scripts in `js/`, styles in `css/`.

**Naming (Steve, Dec 15 2026):** users see **SoCloudyBro** in the app and on the website (page text, emails, the HTML file name stays). Everywhere else, call it **SCB**: pull request and issue titles, commit messages, labels, docs, workflow names, chat with Steve. The GitHub repo was renamed to **Bluebeetlenin/SCB** (Dec 15 2026; the old address redirects). The domain, Vercel project, Firebase project and Worker keep the `socloudybro` names: do not rename them without Steve's explicit "do it". A SkyWalk rename was considered and parked (trademark and domain checks not done).

## First thing every session
```bash
git push origin scb/main
```
`.claude/settings.json` grants `Bash(git push*)`. Then verify: `git log --oneline origin/scb/main -3`

## Branches
- `scb/main` — production. Always push here.
- `claude/file-error-check-test-41ozdr` — dev/isolated only.
- Never force-push. Never push to any other branch without explicit permission.
- **Pull requests:** open every PR from a `claude/*` branch as ready for review (not draft). Emil chose this so nothing waits on a manual "Mark ready". `.github/workflows/auto-merge.yml` then merges it once the CSP check and the Vercel preview are green, and starts Remote Deploy. To stop one, add the `hold` label before it goes green (or open that PR as a draft). So only open a PR when the work has passed the checklist below.

## GitHub is the hub (Claude for fullstack, v0 for UI design)
- Everything arrives as a pull request into `scb/main`. Nobody pushes to `scb/main` directly.
- Claude works on `claude/*` branches. Those PRs merge themselves once ready and green (see above).
- v0 works on `v0/*` branches. **Those never auto-merge** (`auto-merge.yml` only handles `claude/*`). Label them `hold`, port the design into the plain-HTML app (no React, `data-act` handlers, CSP rules), add tests, and let the owner merge by hand after reading the Vercel preview.
- `V0_DESIGN_BRIEF.md` is what v0 is told: our colours, the hard rules, and the PR flow.
- `.github/workflows/pr-checks.yml` runs `node scripts/full-check.js` on every PR from any branch. It is informational; a red result means do not merge.

## Deploy pipeline
Push `scb/main` → GitHub Action → `scripts/csp_check.py` (validates against `vercel.json` + live CSP, waits up to 10 min) → gzip HTML → Cloudflare Worker → Firebase RTDB `admin_site/html`. App auto-updates via site-update banner.

Vercel's Production Branch is `scb/main` (set Nov 23 2026), so a merge there also deploys JS/CSS/i18n files. `scripts/csp_check.py` runs twice before the HTML goes to Firebase: against the repo's `vercel.json` and against the CSP header production actually serves, so a build the live CSP would block never reaches users.

**Verify deploy:** GitHub Action green → RTDB `admin_site/html` updated → live app shows site-update banner (~30s after Action).

## File structure & load order
Scripts are plain (non-module) files sharing one global scope. **Order matters** — top-level code may only use names from the same file or an earlier one.

| Folder | Contents |
|--------|----------|
| `js/core/` | config, errors, diagnostics, encryption, data |
| `js/auth/` | login, account, sign-in |
| `js/chat/`, `js/calls/`, `js/social/` | conversations, messages, voice, profiles, groups |
| `js/admin/`, `js/safety/`, `js/ui/`, `js/dashboard/` | admin, moderation, widgets, home |
| `js/privacy.js`, `js/consent.js` | load after main files |
| `css/` | loaded in HTML order; later files override earlier |

Loaded last: `js/chat/{search,note-to-self,events}.js`, `js/calls/call-links.js`, `js/safety/requests.js`, `js/ui/buttons.js`. These wrap earlier functions — keep that order.

`init()` runs on `DOMContentLoaded` (end of `js/ui/widgets.js`). Guard names defined in later files:
```js
const orig = typeof someFn === 'function' ? someFn : null;
```
Root cause of the Nov 2026 splash-screen force-dismiss bug (`onMsgInput`, `msgKeydown`).

## Key functions
| Function | File/Line | Purpose |
|----------|-----------|---------|
| `scbErr(code, msg, detail)` | core/errors ~5975 | Structured error creation |
| `selfHeal(code, err, opts)` | core/errors ~6100 | Auto-recovery |
| `_runSCBChecks(onProgress)` | core/diagnostics ~6783 | Full diagnostics suite |
| `_tryUpgradeToCustomAuth(n, proof)` | auth ~7013 | Auth upgrade flow |
| `registerOrUpdate(...)` | auth ~8407 | User registration/profile write |
| `_bannerRow(id)` | ui ~8843 | Add banner to `#top-banner-stack` |
| `enc(str)` / `dec(str)` | core/encryption ~7197/7216 | Message encryption |
| `hashPasswordV2(p, salt, iter)` | core ~10938 | PBKDF2-HMAC-SHA256, 210K iterations |
| `applySiteUpdate()` | chat ~21044 | Apply Firebase-pushed HTML update |

## CSP — critical rules
After editing any inline `<script>` in `SoCloudyBro.html`, run:
```powershell
powershell -File scripts/update-csp-hashes.ps1
```
Commit `vercel.json` with the HTML. If you skip this, the browser blocks the script and the app freezes on the splash screen (happened Nov 22 2026).

The script also covers static `on*="..."` handlers. Handlers built inside JS strings must be constant text or the CSP blocks them. For selects use `data-change`. When `csp_check.py` warns the CSP header is getting large (~60 bytes per hash), run `powershell -File scripts/update-csp-hashes.ps1 -Prune` to drop unused hashes.

For JS-built UI: use `data-act` + delegated click handler (end of Block F), or `.onclick =`. **Never** `onclick="..."` strings in `innerHTML` — they're not hashed → CSP violation.

**Firebase RTDB CSP (learned Nov 24 2026):** RTDB hops to shard hosts like `s-gke-euw1-nssi2-7.europe-west1.firebasedatabase.app`. `connect-src`, `script-src`, and `frame-src` all need `*.europe-west1.firebasedatabase.app`, not exact hostnames. After any CSP change, **test while logged in**: `firebase.database().ref('.info/connected').once('value',s=>console.log(s.val()))` must return `true`.

If Firebase SDK caches a WebSocket failure (`firebase:previous_websocket_failure` in localStorage), it falls back to long-polling. The one-time reset near `firebase.initializeApp` clears it — bump `scb_ws_reset_vN` to re-run for all users.

## Banner system
`_bannerRow(id)` → `#top-banner-stack`. Never use `onclick=` strings. Use `.onclick =` on created elements.
Classes: `.tbr-btn-action` (primary) · `.tbr-btn-ghost` (secondary) · `.tbr-dismiss` (✕) · `.tbr-progress/.tbr-progress-fill` (countdown)
CSP-fixed banners: security-setup, site-update, edit-bar, key-change, birthday.

## Firebase
Project: `socloudybro-b8606`. Owner: `bluebeetlenin01@gmail.com`. RTDB: `europe-west1`.
**Do NOT run destructive operations on live production data.**

RTDB top-level nodes: `users/<number>` · `msgs/<roomId>/<msgId>` · `admin_site/html` · `admin_site/audit_log` (ordered by push key, not `at`)

Auth flow: anonymous → bootstrap write → custom token upgrade → full profile write.

For `.on('value', cb)` listeners, always provide an error callback:
```js
ref.on('value', snap => { /* ... */ }, err => scbErr('FB_LISTEN', 'denied', err));
```

## Key CSS variables
`--accent:#5A52D5` · `--bg:#12161a` · `--surface:#1e252b` · `--danger:#d13438`
`--border2` · `--shadow-lg` · `--r-card:8px` · `--muted` · `--surface2`

## Testing & verification checklist
Before committing:
- [ ] Correct file? Don't edit a function that has a duplicate in another file
- [ ] Cross-file name reference? Add `typeof` guard
- [ ] New banner? Use `.onclick =` not `onclick=` string
- [ ] New Firebase listener? Add error callback as 2nd arg
- [ ] Edited inline `<script>`? Run `update-csp-hashes.ps1`
- [ ] Edited anything in `js/` or `css/`? Re-stamp `?v=` in the HTML (full-check fails on a stale stamp)
- [ ] Run `node scripts/full-check.js --quick` and fix every FAIL. For a new feature or bigger change run `/gauntlet` (all layers) and report what was not checked
- [ ] Hover, modal, or layout change? Look at it in a browser on desktop and mobile, not only the tests
- [ ] User text going into `innerHTML`? Wrap it in `esc()`. Never trust names, bios or messages
- [ ] Async or Firebase call? Handle failure (`try/catch` or `.catch`) and show the user something, never a silent freeze
- [ ] Lists of people or chats? Use `knownContacts()` and `unreadMessagesIn()` so message requests stay hidden
- [ ] New visible text? Keep it short and plain English (the site translates it). Check it still fits in a long language (de, ru) and flips right in RTL (ar, ur)
- [ ] New modal? Open it with `openModal`/`closeModal` so focus trap, Escape and focus restore work. Only one dialog may open per action
- [ ] Looks right at 390px wide and at desktop, in dark and light, with no overlap or sideways scroll
- [ ] New logic? Add a test in `scripts/local-test/` (copy `devices.test.js`). Fixing a bug? Add the test that would have caught it
- [ ] Nothing leftover: no `console.log` debugging, no secrets or passwords, no commented-out code, no unrelated edits in the diff
- [ ] Touches money, rules, flags or live data? Stop. No money features. Database rules, flag flips and data changes need Steve's explicit "do it"

After merging to `scb/main` (a PR from a `claude/*` branch merges itself once it is marked ready; add the `hold` label to stop it):
- [ ] GitHub Action green (≤2 min)
- [ ] RTDB `admin_site/html` updated
- [ ] Live app shows site-update banner
- [ ] Run `node scripts/local-test/live-check.js` (read-only, logged out, no account needed) and report its result
- [ ] Live check while logged in: `.info/connected` is `true`, no `violates` errors in the console, the changed screen works
- [ ] Tell Steve in two lines what changed and what you could not check

## Mobile / phones
Device emulator: `node scripts/local-test/screens.js <outDir> dark|light [filter] [--lang=ar] [--stress]` shows every layout change on real phone, tablet and desktop sizes. Run it for any layout change and look at `contact-sheet.png`.
Phone styles live in `css/devices.css` under `body.device-phone` (set by JS) and the media queries there. Toasts sit at the top on phones so they never cover the composer. Check any layout change at 390x844 (`#chat-header`, `#compose-*`, `#dashboard-grid`).

## Known remaining issues
- Every Firebase `.on(...)` has an error callback (fixed Nov 2026). Keep it that way. `scripts/full-check.js` enforces it.
- All dynamic `onclick=` strings in `innerHTML` were removed (Nov 2026). JS-built UI uses `data-act` + the delegated click handler at the end of Block F (before `init();`), or `.onclick =` when `stopPropagation` is needed.
- Modals: `openModal`/`closeModal` manage the z-stack, focus-in and focus-restore. A Tab trap and `a11yEnhance()` live at the end of Block F.
- The `button-label` duplicate ID comes from Google's sign-in widget, not our code.
- Stale as of Dec 21 2026, checked against the actual published rules files: `conversations` has had NO node-level `.write` since the Dec 18 2026 live rules (per-chat write only, for members or admins) — the write-side hole this bullet describes is already closed. What IS still open: `conversations/.read` is unconditional (`auth != null`, only lockdown-wrapped) at the top of the tree, so any signed-in session, including a fresh anonymous one, can read every DM and group message in the app. A rules candidate that scopes it to members (mirroring the write rule's own `memberSet` check) is built and tested: see `DATABASE_RULES_PLAN.md`'s new `DATABASE_RULES_CANDIDATE_CONVO.json` row. Not published — needs the `convo_index` flag rollout, a backfill of `memberSet`, and Steve's explicit "do it", in that order.
- Found Dec 21 2026, NOT closed yet: `users/$uid.write`'s first branch (`!data.exists() && !newData.child('adminAccess').exists()`) let ANY signed-in session, including anonymous, create a `users/<n>` record for ANY free number, any time, no identity or recency check — and `users_private/$uid.write`'s bootstrap branch then let that same session set that uid's `pwd` too. No timing race was even needed: an attacker could permanently squat any unclaimed number with a password of their choosing just by guessing free numbers. Root cause: `signUp()` (`js/auth/account.js`) had to write both nodes anonymously, before the Worker could verify a password and mint the custom token that would let the rules check `auth.token.number == $uid` — there was no identity yet to check at write time, so no rules-only fix could close it. The first step is built, moving the bootstrap write into the Worker: `POST /signup/bootstrap` (version `2026-12-21-signup-bootstrap-1`, uses the Worker's own admin access, ETag compare-and-swap so a losing race gets a clean 409 instead of overwriting the winner). The hole stays open until the old rule exceptions are removed. `signUp()` calls it via `_signupBootstrap()` (`js/core/encryption.js`) and falls back to the old direct writes while the live Worker answers 404 (remove the fallback after deploy). The route refuses reserved and owner numbers and allows 10 sign-ups per IP per hour. Tests: `signup-bootstrap-client.test.js`, `worker/test/signup-bootstrap.test.mjs`. **Not deployed yet** — needs Steve's "do it" (new Worker route, so it needs a live deploy like the other Worker changes above). The old client-writable rule exceptions on `users/$uid` and `users_private/$uid` are left in place for now; removing them is a later, separate rules step once the Worker route is confirmed live and working — don't remove them before then, or new sign-ups break.

- 2FA backup codes: 10 single-use codes made in the browser (`js/auth/login.js`, BACKUP CODES block) when 2FA is turned on or via Settings → "New codes". Only SHA-256 hashes (`scb-backup:<number>:<CODE>`) are stored at `users_private/<n>/backupCodes/<hash>:true`; the Worker (`checkTwoFactor`) verifies and deletes one on use. The Worker must be deployed (by Steve) before backup-code login works live. Tests: `scripts/local-test/backup-codes.test.js`, `worker/test/two-factor.test.mjs`.

- Login order for accounts with 2FA and no email on file: the 2FA code comes first, then the add-email screen (`pending2fa.needEmail` → `_pendingEmailSetup.code` in `js/auth/login.js`). Test: `twofa-before-email.test.js`.

- Admin → Testing tab (`js/admin/testing.js`, owner and admins): quick browser checks, a safe command box (`help`), a tester checklist saved per account in localStorage, and copyable shell commands. Read-only: it never writes live data. Add new checks to `SCB_QUICK_TESTS`, commands to `SCB_TEST_CMDS`/`SCB_TEST_COMMANDS`. Test: `admin-testing.test.js`. New static `onclick` in the HTML needs its hash in `vercel.json` (no `pwsh` here: add it by hand, verify with `python3 scripts/csp_check.py repo`).

- Experimental mode + test accounts (`js/admin/testing.js`, owner only): `scb_experimental` in localStorage shows an orange strip and unlocks the maker. `createTestAccount()` writes `users/<n>` and `users_private/<n>` directly (owner rules allow it), numbers 9000–9899, flagged `testAccount:true`, kinds adult/elderly/teen/child profiles, optional email, verified, 2FA, backup codes, security questions. `deleteTestAccount()` only removes a flagged record in that range. Tester logs in normally in a private window. Test: `test-accounts.test.js`. Never create test accounts outside that range.

- Testing tab extras: **Live health** (`_fetchHealth`: page vs site stamps, `admin_site/html`, Worker `GET /health` which returns only yes/no facts and the version; older Worker without it shows a warning), **Break it** switches (`setBreak`: offline, slow, workerDown, dbDenied; session-only, Experimental mode needed, wraps `fetch` and `fbdb.ref` writes), **Log in as** (copies a test account's number+password saved in this browser's localStorage `scb_test_pw`). Tests: `testing-extras.test.js`, `worker/test/health.test.mjs`. Bump `WORKER_VERSION` in `worker/worker.js` on every Worker change.

- A deleted account keeps a `deleted:true` stub row and/or an `admin_site/reserved_numbers` entry, so its number stays taken on purpose. Owner-only **Release #** (admin Users tab, deleted rows) frees it; it refuses live accounts.
- Family & Parental Controls needs a saved date of birth. Accounts without one see a one-time "Confirm your date of birth" row (locked after saving).
- Reply quotes (`replyTo.name`, `replyTo.snippet`) are stored with `enc()` and read with `dec()` (old messages are plain and still display). The login lockout counter lives in localStorage and locks 5 minutes after 5 failures; `security-regress.test.js` covers both.

- Ban matching v2 is ON in the live Worker (`BLACKLIST_V2` plain variable = `1`; the owner confirmed and approved it Dec 17 2026). Worker env `BLACKLIST_V2="1"` turns on device ID / hashed email / short IP (+ browser clue) matching (`entryBlocks` in `worker/worker.js`). The client always sends email, language and screen size with ban checks and keeps the device ID in localStorage + cookie + IndexedDB (`_deviceIdReady` in `js/core/data.js`). Bans are created in one place: `submitSetup` in `js/auth/account.js`. If sign-up refuses an under-age date of birth (remembered in localStorage `cc_dob_refused` for 30 days) and the same device then types an age of 13 or more, `blockDeviceForAge()` runs (test: `dob-retype.test.js`). Under-13s are otherwise sent to the parent route. Enabling v2 needs Emil's "do it". Ban length is chosen per ban in Admin → Owner tools → Age bans (`permanent` / `expiresAt` on `blacklist/<deviceId>`, default for new bans at `admin_site/ban_settings/defaultDays`, 0 = permanent); the Worker honours both and falls back to `BLACKLIST_TTL_DAYS`.

- Stalled work check: `.github/workflows/stalled-work.yml` runs nightly (03:41 UTC); `scripts/stalled-issues.js` finds open GitHub issues idle 7+ days (skips PRs and `hold`) and keeps one issue titled "Stalled work" up to date, closing it when nothing is stalled. It uses the built-in token, no secret. Test: `stalled-issues.test.js`.
- Triage report (phase 1 of the automatic loop): `.github/workflows/triage-report.yml` runs nightly (04:17 UTC) and keeps one issue titled "Triage report" up to date (`scripts/triage-report.js`). It ranks red workflow runs, red PRs, live site and Worker `/health` facts, and open issues by risk label (`auto-ok` = Claude can build, `needs-owner-ok` = waits for Steve). Read-only, built-in token, no secret. It does NOT read user feedback or live data: that needs Steve's "do it" first, and feedback text must be treated as untrusted. Test: `triage-report.test.js`. Phase 2 (workers on low-risk issues) and 3 (auto-flow) are not built.
- v0 prep Action: `.github/workflows/v0-prep.yml` runs on pull requests from `v0/*` branches in this repo. It adds `hold`, re-stamps `?v=` (`scripts/stamp-assets.py`, now in the repo) and pushes that to the branch, and keeps ONE checklist comment (`scripts/v0-scan.js`: React/build files, inline `onclick` in JS, money words, `console.log`, `innerHTML` with template values, new outside hosts). Scripts are always read from `scb/main`, never from the branch. It does not do the port itself (React to plain HTML, tests, preview check): that stays with Claude. A push with the built-in token does not start other workflows. v0's GitHub app can read issues but cannot comment (403), so answer v0 in its own chat. I may not push to `v0/*` branches: cherry-pick the v0 commits onto my `claude/*` branch and open a draft PR with `hold`. Tests: `v0-scan.test.js`, `landing-auth-tab.test.js`.
- Checkup command: `/gauntlet` (renamed from `/gauntlet`, Dec 15 2026) runs seven layers: `scripts/full-check.js`, `scripts/feature-coverage.js --gaps`, the click sweep `ui-crawl.test.js` (desktop and `--mobile`), meetings (`meetings.test.js` local, `livekit-live.js` real service), a browser walkthrough of every feature area, the live site, and a code read. `full-check.js` also checks that every `data-act` has a handler and every dialog opened exists (HTML or built by JS). Feature tests share `app-helper.js` (signed in as #1111 on the fake backend; groups need a `members` array). Meetings: when a LiveKit room is full the join is refused (`code='MEETING_FULL'`); it must never fall back to the mesh. LiveKit media cannot be verified from the Claude cloud sandbox (its proxy blocks port 7881): run the manual GitHub workflow "LiveKit check" (`livekit-check.yml`, workflow_dispatch, `LIVEKIT_STRICT=1`) or the script on a normal machine. The token proxy issues room-scoped join-only tokens that live about 6 hours.
- Landing type (Dec 16 2026): the old SCB energy is back: bold Inter (800 headlines, 700 buttons), accent `#5A52D5` filled buttons, no DM Mono caps. It is one override block at the end of `css/landing.css`; keep copy short.
- Landing page look (Dec 16 2026): v0's glass-and-paper restyle (`css/landing.css`, from PR 46 on `v0/glass-landing`) plus dark-theme glass art. CSS shapes looked flat, so the art is **pre-rendered 3D images**, like the reference page: `images/landing/{hero,hero-m,banner,cta}.webp` (about 20 KB each) used as CSS backgrounds on `.lp-sky::before`, `.lp-banner` and `.lp-cta::before`. Dark uses `{hero,hero-m,banner,cta}.webp`, light uses the `*-light.webp` twins (pale backdrop, same shapes); CSS picks them through `--art-*` variables per theme, and the cloud SVGs are hidden. Re-make or change them with `scripts/render-art/` (three.js in headless Chromium, software WebGL, rounded glass with iridescence and dispersion): `npm install three@0.170.0 --prefix /tmp/scb-three`, then `THREE_DIR=/tmp/scb-three/node_modules/three node scripts/render-art/render.js [hero|hero-m|banner|cta][-light]`; edit shapes in `configs.js`. Keep each image under 150 KB. Test: `landing-prism.test.js`. v0 can also be driven through the v0 connector (list chats, read messages, send messages); it costs v0 credits and stops working at 0.
- Planning flow: Claude plans and builds (full stack), v0 designs UI. Work is tracked as GitHub Issues with labels `auto-ok` (low risk: copy, CSS, tests, docs), `needs-owner-ok` (database rules, flags, Worker, auth, live data: waits for Steve's "do it") and `design` (v0 brief first, ported to plain HTML, `v0/*` branch labelled `hold`). The four labels (`auto-ok`, `needs-owner-ok`, `design`, `hold`) exist on the repo; issue forms are in `.github/ISSUE_TEMPLATE/` (feature, bug, design). Gemini, Linear, Devin, Cursor and Jules were checked and not adopted (free tiers use content for training or are unreliable, and Claude already knows our rules).

## Common pitfalls
1. **Wrong file** — Grep finds the function but it's in the wrong file. Check the path before editing.
2. **Silent Firebase denial** — listener fires with `null` snap. Always check `snap.exists()` + add error callback.
3. **Auth not ready** — `firebase.auth().currentUser` is null at startup. Never read user data before `onAuthStateChanged`.
4. **innerHTML + onclick** — CSP trap. Use `createElement` + `.onclick =` or `data-act`.
5. **Missed CSP hash** — edited an inline script but didn't run `update-csp-hashes.ps1`. App freezes on splash.

## Product rules
- **No money features, ever.** No payments, crypto, NFTs, tipping, subscriptions, premium tiers, or ads. Don't propose or build them.

## Future monetization direction (post-launch only — do not build now)
SCB's infra is free (Firebase free tier, Vercel, Cloudflare), so there is no financial pressure. This makes the donation model stronger than Signal's — no desperation, no banners, just a quiet opt-in.

**Planned: voluntary donation fund**
- "Support SCB" button in settings — fully optional, zero pressure
- Donations go toward: developer time, security audits, community feature bounties
- Core messaging, calls, and all features stay free for everyone forever
- Donors get no special access — this is not a premium tier

**Future premium options to evaluate when SCB is a fully built product:**
- Cosmetic tier (~$3–5/mo): themes, animated avatars, exclusive stickers — never gates communication features
- B2B messaging API: businesses pay per message to reach users, users receive free
- Community subscriptions: group owners charge members, SCB takes ~10–20%

Do not implement any of the above until Steve explicitly says SCB is ready.

## User preferences (Steve)
- Push immediately after every commit — never leave things unpushed.
- Stay in the same chat session, don't start fresh.
- Fix issues AND improvements in the same session.
- Short, direct responses. No lengthy explanations unless asked.
- Public speaking coach: keep language clear, confident, no filler.
- App should look and feel polished — visual improvements always welcome.
- Moving glass shapes (Dec 16 2026): the landing art is now a shape-free backdrop (`images/landing/{hero,hero-m,banner,cta}[-light].webp`) plus one transparent image per shape (`images/landing/s/<set>-<n>.webp`, cut out with a silhouette mask). `js/landing.js` builds the `<i class="lp-s lp-s-<set>-<n>">` elements (counts 11/8/11/11 must match `scripts/render-art/configs.js`); `css/landing-shapes.css` is GENERATED by `scripts/render-art/make-css.js` (positions in % of a cover-cropped layer, plus per-shape drift/tilt vars) and `render.js` runs it. Motion is CSS only (`lp-drift`, slight translate + tilt), off under `prefers-reduced-motion`. Re-make with `THREE_DIR=... node scripts/render-art/render.js` (all 8 names), then `python3 scripts/stamp-assets.py`. Test: `landing-motion.test.js`. Each shape type appears once per set, shapes stay inside the frame (clamped in `relax()`), sprite crop is 0.9 x shape size so rotated cubes are not cut.
- Gotcha: a PR that is marked ready can merge while you are still pushing to its branch. Check `git branch -r --contains <sha>` against `origin/scb/main` after a merge; commits pushed after it need a NEW `claude/*` branch off `scb/main` (force-pushing the old branch is blocked).
- Worker hardening (Dec 17 2026, DEPLOYED the same day with Steve's "do it"; live version `2026-12-17-hardening`, previous version number 56 is the rollback; deployed through the Cloudflare API by fetching the live script, applying the PR 51 edits and checking the SHA-256 matched `worker/worker.js` before upload, secrets kept with `keep_bindings`): CORS allows production plus only `socloudybro-*-syntax-group.vercel.app` previews; `/giphy` is limited to 120/hour per IP (`giphy_ip`); `/claude-deploy` compares the key in constant time (`safeEqual`). Test: `worker/test/hardening.test.mjs`. Later Worker deploys: `cd worker && wrangler deploy`, or the same API route.
- Cross-browser check (Dec 17 2026): `.github/workflows/cross-browser.yml` (every PR and by hand) runs `scripts/local-test/cross-browser.js` on the landing page in Chrome/Pixel, Safari/iPhone (Playwright WebKit) and Firefox, phone and desktop, dark and light, and uploads screenshots. This Claude sandbox has only Chromium: for the others run `PLAYWRIGHT_BROWSERS_PATH=<dir> npx playwright install webkit firefox` (separate folder, never reinstall over `/opt/pw-browsers`), then `PLAYWRIGHT_BROWSERS_PATH=<dir> node scripts/local-test/cross-browser.js <out>`. Headless WebKit/Firefox cannot make a camera stream, so meeting video still needs a real phone.
- Dialog rules (Dec 17 2026): background prompts (account recovery after launch, what's new) must run through `whenNoModalOpen(fn)` (`js/notifications.js`) so they never open on top of a dialog the user already has open; open dialogs only with `openModal`. Escape closes the top dialog even while typing in one of its text fields (not in the chat box or search). Test: `modal-stack.test.js`. Audit all dialogs: open each, check one entry in `_modalZStack`, focus inside, Escape closes only the top one.
- Gauntlet extras (Dec 17 2026): `scripts/local-test/{cross-video,lang-sweep,a11y-sweep,notifications-sw.test}.js` and `scripts/remote-check.js <workflow.yml>` (runs a manual GitHub workflow and prints its PASS/FAIL lines; real LiveKit media passes on GitHub's runner). Cross-browser workflow runs the first three on every PR. a11y: dark-theme text on `--surface` must be ≥4.5:1 (use `--accent-bright`, `--muted`, not `--accent`/`--muted2`, for small text); icon buttons need `aria-label`.
- Live login check (Dec 17 2026): `.github/workflows/live-login-check.yml` runs nightly (05:23 UTC) and by hand. It logs in to the live site as a dedicated test account (GitHub secrets `SCB_NUMBER`, `SCB_PW`, never on PRs) with `scripts/local-test/live-login-check.js`: splash gone, `.info/connected` true, no CSP errors, screens open. Keep that account without 2FA, or the check stops at the code screen with a warning.
- Gauntlet upgrade (Dec 17 2026): `node scripts/gauntlet.js [--quick] [--no-live] [--no-remote]` runs every automatic layer and prints one table (SKIP is never a pass). New: `walkthrough.test.js` (every feature area, phone+desktop), `sign-in-diag-buttons.test.js` (the three formerly untested files), `visual-diff.js` (renders `scb/main` vs the branch via `SCB_ROOT`, lists changed screens; runs on every PR, artifact `visual-diff`), `device-probe.js` + `.github/workflows/real-devices.yml` (manual: Android Chrome emulator with a virtual camera, iOS Simulator Safari; macOS minutes cost 10x on this private repo). `serve.js` honours `SCB_ROOT`.
- Real devices (Dec 17 2026): `real-devices.yml` (manual) runs the app in real Android Chrome (emulator, virtual camera) and, if asked, iOS Safari (Simulator, no camera). Android PASSED on GitHub's runner: landing loads, no errors, camera stream plays (the emulator is slow: the app took ~37 s to show there, software GPU and Chrome 113). Default input is `android`; `ios` costs macOS minutes (10x on this private repo) and has not been run yet. Pages must be `http://localhost` (adb reverse) or https, or Chrome has no crypto or camera. Run it with `gh api -X POST repos/Bluebeetlenin/SCB/actions/workflows/real-devices.yml/dispatches -f ref=scb/main -f 'inputs[which]=android'`, then read the `android-probe` artifact (`android.json`, `android.png`) and judge with `node scripts/local-test/device-probe.js judge <json> --need-camera`.
- Database rules fix session (Dec 18 2026): attack probe turned into `scripts/local-test/rules-attack.test.js` (emulator, mode `hardened` in `rules-lib.js`). `DATABASE_RULES_NOW.json` is the publish-first rule set (no app migration needed); `DATABASE_RULES_PROPOSED.json` stays the final staged set. Neither is published: publishing needs Steve's "do it" and the order in `DATABASE_RULES_PLAN.md` (ship app first: the update banner now reads only `admin_site/html` and `/note`). Regenerate both with `node scripts/build-proposed-rules.js` after any rules change; tests compare the files. Changing a node's rule? Grep the client first: `calls` keys are `a_b` (sorted numbers), feedback ids end in `_<number>`, a new sign-up writes `blacklist/<device>` while anonymous.
- Login screen (Dec 18 2026): an unknown number or email gets the same message and attempt counter as a wrong password (`SCB-AUTH-14`), so sign-in cannot be used to find accounts. Test: `security-regress.test.js`. Add-contact (`SCB-CONT-05`) still says a number is not registered, on purpose: finding people by number is the app's job.
- UI polish layer (Dec 18 2026): `css/polish.css` loads LAST and restyles the sidebar (one-row scrolling pill tabs, search icon in the field, calmer rows and bottom bar), the Admin dashboard (thin borders instead of the ink frame, plain nav labels with a left marker) and Settings cards. Tab/nav text on tinted backgrounds uses `var(--text)` (accent-bright on a 20% accent tint is 4.49:1 and fails axe). Emoji were removed from the Admin nav, sidebar tabs, search placeholder and theme buttons; keep new labels plain text. The 39px strip above the sidebar in screenshots comes from a stale `--banner-stack-h` after banners are dismissed by the test harness, not from the page.

- Lockdown and content guard (Dec 18 2026; the WORKER IS LIVE since Dec 18 2026, now version `2026-12-18-lookup-1` (adds `/login-lookup`; previous `2026-12-18-lockdown-3` is the rollback), deployed with Steve's "do it" through the Cloudflare API: live script fetched, hunks applied, SHA-256 equal to `worker/worker.js` checked before upload, secrets and vars kept, B2 vars added; the DATABASE RULES ARE NOT PUBLISHED YET, so the lockdown switch does nothing until Steve pastes `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json` into the console; the Backblaze copy is set up (secrets `B2_KEY_ID`, `B2_APP_KEY`, `VAULT_ENC_KEY` present)): `js/safety/content-guard.js` blocks unsafe text, file names, file bytes (programs, web pages, fake images) and incoming records before they are sent or drawn, and tells the Worker with `security-incident` (short facts only). Five blocks in 10 minutes set `security_alert`; the owner sees a banner and decides. It never locks by itself. `js/safety/lockdown.js` shows the offline screen (flag `scb_lockdown` in localStorage, fail closed), signs non-owners out and lets only owner #2015 (`ADMIN_NUMBER`) bring it back (Owner Tools card, banner). Worker routes `/security-incident`, `/lockdown/{start,vault,release}` (owner only; `/mint-token` returns 503 `{lockdown:true}` to non-owners while sealed). Start seals first, then copies the database to R2 (`SCB_VAULT`, paged with a cursor, SHA-256 checksums). Nothing is deleted. Rules: `applyLockdown` in `rules-lib.js` wraps every read/write with `lockdown/active != true || owner`; nodes `lockdown`, `lockdown_private`, `security_alert`, `security_incidents` are in both rule files. Tests: `content-guard.test.js`, `lockdown.test.js`, `rules-lockdown.test.js`, `worker/test/lockdown.test.mjs`. The data copy needs NO card: `/lockdown/export` (owner only, one page per call) feeds `scbDownloadBackup()`, which saves `scb-backup-<date>.json` to the owner's device (runs automatically after a lockdown when R2 is not set up; also a button in Owner Tools). R2 (`SCB_VAULT`) is optional and needs a card on file, so it is OFF by default. To go live (each needs Steve's "do it"): deploy the Worker, publish the new rules; optional R2: create bucket `scb-vault`, uncomment `[[r2_buckets]]`. Rollback: Worker version before `2026-12-18-lockdown`; old rules. Not covered: profile name/bio saves and message edits are not scanned; pasted markup can be a false positive. Fake-firebase gotcha: `__fake.seed` does not fire listeners; use `ref().set()`.

- Lockdown vault stores (Dec 18 2026): `vaultStore(env)` in `worker/worker.js` picks Backblaze B2 (S3 API with a hand-made SigV4 signer; env `B2_KEY_ID`, `B2_APP_KEY` secrets, `B2_BUCKET`, `B2_ENDPOINT`, optional `B2_REGION`) or R2 (`SCB_VAULT`); with `VAULT_ENC_KEY` (secret, base64 32 bytes, kept by the owner) every piece and the manifest is AES-GCM encrypted (12-byte IV first). Setup steps for the owner: `VAULT_SETUP.md`; read-back: `scripts/vault-decrypt.js`. Not deployed until Steve says "do it"; secrets are set by Steve, never by me. Test: `worker/test/lockdown.test.mjs` (signature checked against an independent calculation).

- **Live database rules (copied from the console Dec 18 2026): `DATABASE_RULES_LIVE_2026-12-18.json`.** They are NOT what `DATABASE_RULES_NOW.json`/`PROPOSED` were built from: live has no node-level `conversations/.write` (per-chat write only for members or admins) and a tighter `users_private` create rule. **Do NOT publish `DATABASE_RULES_NOW.json` or `PROPOSED`: they would loosen live protections.** The one to publish is `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json` (live rules + ONLY the lockdown switch; `node scripts/local-test/rules-live-lockdown.test.js` proves the difference is nothing else; `rules-lockdown.test.js` runs it in the emulator as mode `live`). Publishing still needs Steve's "do it" and a console copy-paste. Backup/rollback = the live file. Re-copy the live rules from the console before any later change.

- Gauntlet exposure layer (Dec 18 2026): `scripts/local-test/exposure.test.js` (offline; every tracked file or folder in the repo root that is not part of the website must be in `.vercelignore`, or Vercel serves it publicly), `secret-scan.test.js` (offline; no key, token or private key in tracked files; put `scan-ok` on a line for a deliberate fake), `exposure-live.js` (live, GET only; fails if an internal file is served; `scripts/gauntlet.js` runs it as layer 6). It found `.github/` and `V0_DESIGN_BRIEF.md` served publicly; both are now ignored. Adding a new root file? Add it to `.vercelignore` or to `PUBLIC_ROOT` in `exposure.test.js` on purpose.

- **Rules on file (saved Dec 18 2026):** the rules published in the Firebase console right now are the ones in `DATABASE_RULES_LIVE_2026-12-18.json` (copied from the console by Steve; lockdown switch NOT in them). That file is the rollback: paste it back and Publish. `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json` is the next set to publish (adds only the lockdown check). If Steve publishes it, change this line to say so and keep the older file. Claude cannot read the console (the Firebase tool has no access to this project), so after any console change ask Steve to paste the rules and save them here as a dated `DATABASE_RULES_LIVE_<date>.json`.

- Email/birth date move, step 3a (Dec 18 2026): the app no longer writes `email`/`birthdate` to `users/<n>` (private copy only; public `bday` stays). Worker route `POST /migrate/email-dob` (owner only; modes `dry` counts only, `copy` never overwrites, `strip` refuses unless 0 missing and 0 conflicts, `restore` undo; answers never hold an email or date), version `2026-12-18-migrate-1`. Copy and strip each need Steve's explicit "do it". Test: `worker/test/migrate-email-dob.test.mjs`.

- Email/birth date move, step 3b (Dec 18 2026; the Worker is LIVE since Dec 18 2026 as version `2026-12-18-migrate-2`, deployed with Steve's "do it" after he saved a data copy; SHA-256 checked equal to `worker/worker.js`, 17 bindings kept; rollback = version `2026-12-18-lookup-1`; dry and copy HAVE been run (13 accounts, 0 to copy, 0 conflicts); strip has NOT been run and needs a fresh "do it"): Worker `POST /admin/account-email` (owner only, audit-logged, used by the admin account card via `_parentWorker`), `POST /family/child-private` (only the parent who made the child; stores the child's birth date privately + public `bday`; never overwrites; the app keeps the date on the record if the call fails). Deleted accounts are already covered by the app (`performScheduledAccountDeletion` removes the private node and blanks the public stub). `scripts/local-test/live-pii-check.js` (live, test account via `SCB_NUMBER`/`SCB_PW`, counts only) must show 0 readable emails/birth dates after the strip. Tests: `worker/test/account-routes.test.mjs`, `child-private.test.js`. Admin-deleted accounts (not self-deleted) are not cleared by the Worker yet.

- Migration commands (Dec 18 2026): the one-off Owner Tools buttons were replaced by commands in the Admin → Testing tab command box (`js/admin/testing.js`, `SCB_TEST_CMDS.migrate`): `migrate dry` (counts only) and `migrate copy` (asks to confirm, copies to the private records, then a dry check). Owner only. `migrate strip` (removes email and birth date from the shared user list; the Worker refuses with 409 unless 0 to copy and 0 conflicts; asks to confirm) and `migrate restore` (the undo) were added Dec 19 2026. The owner runs them in his own session; Claude never does. Strip makes about 30 Worker subrequests at 13 accounts (cap is 50 on the free plan): if it reports failures, run it again, and batch the writes before the account count grows. After a strip, run it again after about 1 hour and 1 day (old cached pages can write the fields back). New test features go in as commands, not buttons. Test: `migrate-command.test.js`.

- **Rules published (Dec 18 2026, reported by Steve):** `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json` is now the live rule set in the Firebase console (live rules + only the lockdown switch). Rollback is still `DATABASE_RULES_LIVE_2026-12-18.json`: paste it back and Publish. The older "not published yet" lines above are out of date; the lockdown switch now takes effect. A lockdown drill still needs Steve's "do it". Claude has not read the console; after live checks, a dated copy of the published rules needs Steve to paste them.
- Pre-strip login fix (Dec 18 2026): password login calls `scbHydrateUserPrivate(user)` (`js/core/data.js`) right after the token upgrade, so a public record without `email`/`birthdate` still logs in without the add-email screen. `submitLoginSetEmail` and `_markEmailVerified` write the email to `users_private/<n>/email` only (`scbSavePrivateEmail`). Test: `login-private-email.test.js`. The strip must wait until this is merged and live.

- Rules candidate (Dec 19 2026, NOT published): `DATABASE_RULES_CANDIDATE_READS.json` = the published rules (`DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json`) with ONE change: `reports`, `blacklist`, `spam_flags` readable by admins only. Built by `node scripts/build-candidate-rules.js`, tested in the emulator by `rules-candidate-reads.test.js` (29 checks, candidate and published). The clause `data.val() == newData.val()` in the users and reports write rules never matches whole records (emulator), so it is dead; do not rely on it or "fix" it. A rule list from another agent (Dec 19) was checked: most items are wrong or touch paths the web app never uses (`notifications`, `reactions`, `pin_messages`, `polls`, `invites`, `leaderboards`); the real finds are the three reads above, the whole-tree `conversations` read (needs the `convo_index` flag, staged in `DATABASE_RULES_PLAN.md`), and that `invite_codes` and `user_convos` have no rule (the catch-all denies them; not yet checked live). Publishing needs Steve's "do it".

- **Rules published again (Dec 19 2026, reported by Steve):** `DATABASE_RULES_CANDIDATE_READS.json` is now the live rule set in the Firebase console (the Dec 18 rules plus admin-only reads of `reports`, `blacklist`, `spam_flags`). Rollback: paste `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json` back and Publish. After it: live login check, `live-check.js` and `exposure-live.js` passed. The "Rules candidate (NOT published)" note above is now out of date. Claude has not read the console; a dated copy needs Steve to paste the rules.

- **Strip RUN (Dec 19 2026, by Steve in his own session):** `migrate strip` answered "25 changed, 0 failed"; the shared user list now has 0 emails and 0 birth dates (13 accounts, 0 to copy, 0 conflicts). One live login check right after it showed `waiting` (not reproduced; the next run passed on phone and desktop, so it was most likely the run overlapping the strip or a cached page). `live-login-check.js` now prints which login step is showing when it fails. Still to do: repeat `migrate strip` after about 1 hour and 1 day; step 4 rules (refuse client writes of `email`/`birthdate`) need Steve's "do it". The older "strip has NOT been run" lines above are out of date.

- Password hash plan (Dec 19 2026, PLAN ONLY, nothing built): older accounts still carry `pwd` on the public `users/<n>` record (readable by every signed-in session, so crackable offline). `PASSWORD_HASH_PLAN.md` lists every reader and writer of the public `pwd` to change first, then a Worker `pwd` dry/copy/strip/restore mode and a rules step; each live step needs Steve's "do it". `invite_codes` and `user_convos` are only used behind the `convo_index` flag (off), so no rules are missing for what runs today.

- Password hash step 1 BUILT (Dec 19 2026, app only, nothing live changed): a new child profile writes its hash to `users_private/<n>/pwd` only (aborts if that write fails); Change password never skips the current-password check when this device has no hash (it asks the Worker via `checkPasswordWithServer`) and replaces the public hash only where one already exists (the Worker prefers it, so the two must move together). Test: `password-private.test.js`. Still to do from `PASSWORD_HASH_PLAN.md`: Worker private-first read and `pwd` dry/copy/strip/restore (needs "do it"), rules step, re-verify. Fake-firebase gotcha: a background save can drop a freshly set field on the same page; test such cases in a fresh page.

- Password hash step 2 BUILT, DEPLOYED Dec 20 2026 with Steve's "do it" (live version `2026-12-19-pwd-1`, live script hash equalled `worker/worker.js`, 17 bindings kept, rollback = `2026-12-18-migrate-2`; nothing changes until a `migration/pwd_moved` marker exists) (Dec 19 2026): `worker/worker.js` version `2026-12-19-pwd-1` adds `POST /migrate/pwd` (owner only; `dry`, `copy`, `strip`, `restore`; counts only; copy/strip/restore each go out as one batched database request) and changes `addPrivatePassword`: an account created before Oct 12 2026 uses its private hash only when `migration/pwd_moved/<n>` is `true` (clients cannot write `migration`), so a hash planted in `users_private` for an old number is never trusted. Command: `migrate pwd dry|copy|strip|restore` (Admin → Testing, owner). Tests: `worker/test/migrate-pwd.test.mjs`, `migrate-pwd-command.test.js`. Live order, each needing Steve's "do it": (1) deploy the Worker (live script fetched, hunks applied, SHA-256 equal to `worker/worker.js`, secrets kept; rollback = version `2026-12-18-migrate-2`), (2) save a data copy, `migrate pwd dry` then `copy`, (3) live login checks (normal, 2FA #2015, passkey, test account), (4) `migrate pwd strip`, repeat after 1 hour and 1 day, (5) rules refusing client writes of `pwd`.

- Missing-account sign-out (Dec 20 2026): a device with a saved login (`cc_me`) but no `users/<n>` record (or only a leftover with no `number`, e.g. `prefs`) could browse but never got a Worker session, so every send showed "message queued" forever (seen with #22222). `launch()` (`js/auth/login.js`, before `applyPendingAccountReset`) calls `scbAccountMissing(number, users)` (`js/core/data.js`) and signs the device out with a plain message. It must NOT live in `registerOrUpdate`: sign-up creates the first record through it (`submitSetup`), and the first version there signed new sign-ups out (live Dec 20 2026 for about 2 hours, found by the gauntlet via `private-profile.test.js`, fixed in the next PR). It only fires when a direct read answered, the record is missing, and the account list loaded with other accounts: offline or a failed read never signs anyone out. Test: `account-missing.test.js`. Admin Diagnose shows such a leftover as "accounts missing a number". The #22222 stub was deleted by Steve in the console on Dec 20 2026.

- Security audit (Dec 21 2026): full F12/backend/rules check against the actual published rules (`DATABASE_RULES_CANDIDATE_READS.json`), confirmed in the emulator with fake data (no live data touched). Two fixes built and tested from it, **NOT published**:
  - `DATABASE_RULES_CANDIDATE_ADMIN.json` (built by `node scripts/build-candidate-admin-rules.js`, from the published rules): the admin branch of `users/$uid.write` let ANY account with `adminAccess` — even the lowest level — write the entire record of ANY other user, with no field restriction, so a moderator could set its own `adminAccess` to `{level:'owner'}` (full self-escalation) or overwrite the real owner's `pwd` (account takeover). The fix requires that branch to leave `adminAccess` and `pwd` exactly as they were; every legitimate admin write (ban/unban, clear 2FA, etc. — none of which touch those two fields) is unaffected. Test: `rules-candidate-admin.test.js`.
  - `DATABASE_RULES_CANDIDATE_NOANON.json` (built by `node scripts/build-candidate-noanon-rules.js`, chained from `CANDIDATE_ADMIN.json`): a plain anonymous session (no sign-up at all) could read `conversations` (every DM and group message), `calls`, `voice`, `races`, `syntax_meetings`, `feedback`, `invites`, `leaderboards`, `presence`, `user_stats`, `read_receipts` and `updates` — all of it behind only `auth != null`, which an anonymous session satisfies for free. The fix adds `auth.token.firebase.sign_in_provider == 'custom'` to those 12 reads; confirmed by grep that the app never reads any of them before a real sign-up. `users` and `admin_site` are deliberately left alone (sign-up's own number-check and the site-update banner both still need an anonymous read of them — a bigger, separate fix). Does **not** scope `conversations` down to members-only — that's the already-tracked, migration-dependent `DATABASE_RULES_CANDIDATE_CONVO.json` (needs `convo_index` + a `memberSet` backfill first); the two compose once CONVO is ready. Test: `rules-candidate-noanon.test.js`.
  - Also found: a chat member could inject raw HTML via a hostile reaction "emoji" string — `renderReactions()` in `js/chat/extras.js` built the chip with `innerHTML` and no `esc()`, the one unescaped spot in the codebase. **Fixed (Dec 22 2026):** wrapped the emoji in `esc()`. Test: `reaction-xss.test.js` (proves the old code injects a real element and runs script; the fix shows it as escaped text).
  - Also found: security-question account recovery minted a session with no 2FA check at all, even on an account with 2FA turned on — `checkTwoFactor()` in `worker/worker.js` only triggered for password/Google logins, so the two answers alone were enough. **Fixed (Dec 22 2026, not deployed yet — needs Steve's Worker-deploy "do it"):** `checkTwoFactor()` now requires a code for anything except a passkey (password, Google, and security-answer recovery all need it; a passkey is already a hardware-backed second factor). Worker version bumped to `2026-12-22-2fa-recovery-1`. The client side changed too, so recovery still works for a 2FA account instead of dead-ending: `recoverSubmitStep()` (`js/auth/login.js`) now shows a code step (`#recover-step-2fa` in `SoCloudyBro.html`) between the security answers and the new-password step, whenever `_totpRequired()` says this account needs one and the device isn't trusted — same decision the password-login screen already makes, reused here so "wrong answers" and "needs a code" are never confused with each other. Tests: `worker/test/two-factor.test.mjs` (server), `recovery-2fa.test.js` (client flow, screenshots checked at desktop and phone).
  - Publishing either rules candidate still needs Steve's explicit "do it" and a console paste, same as every other rules file here.
