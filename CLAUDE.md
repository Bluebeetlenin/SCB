# SoCloudyBro — Claude context

**Keep this file current.** If you learn something a future session should know — a bug fix, a new pattern, a gotcha, a changed file structure — add it here before you push. This file is the team memory.

**The repo is public (since Dec 28 2026).** Anyone can read every commit, pull request, comment and Actions log. Never commit secrets, personal data or notes on an unfixed weakness; report those to the owner in chat.

Chat app. Markup in **`SoCloudyBro.html`**; scripts in `js/`, styles in `css/`.

**Naming (Steve, Dec 15 2026):** users see **SoCloudyBro** in the app and on the website (page text, emails, the HTML file name stays). Everywhere else, call it **SCB**: pull request and issue titles, commit messages, labels, docs, workflow names, chat with Steve. The GitHub repo was renamed to **Bluebeetlenin/SCB** (Dec 15 2026; the old address redirects). The domain, Vercel project, Firebase project and Worker keep the `socloudybro` names: do not rename them without Steve's explicit "do it". A SkyWalk rename was considered and parked (trademark and domain checks not done).

## First thing every session
```bash
git fetch origin scb/main && git log --oneline origin/scb/main -3
```

## Branches
- `scb/main` — production. A branch ruleset refuses direct pushes, force-pushes and deletion: changes arrive by pull request with `full-check` passing.
- `claude/file-error-check-test-41ozdr` — dev/isolated only.
- Never force-push. Never push to any other branch without explicit permission.
- **Pull requests:** open every PR from a `claude/*` branch as ready for review (not draft). Emil chose this so nothing waits on a manual "Mark ready". `.github/workflows/auto-merge.yml` then merges it once the full check, the CSP check and the Vercel preview are green, and starts Remote Deploy (about 15 minutes after the push). To stop one, add the `hold` label before it goes green (or open that PR as a draft). So only open a PR when the work has passed the checklist below. A PR that changes `.github/`, `scripts/auto-merge-gate.js`, `scripts/csp_check.py` or `.claude/settings`/`hooks` never merges by itself: ask the owner, then merge it by hand.

## GitHub is the hub
- Everything arrives as a pull request into `scb/main`. Nobody pushes to `scb/main` directly.
- Claude works on `claude/*` branches. Those PRs merge themselves once ready and green (see above).
- Only `claude/*` pull requests auto-merge. The owner merges any other branch by hand.
- `.github/workflows/pr-checks.yml` runs `node scripts/full-check.js` on every PR from any branch. Auto-merge waits for it to pass (Dec 22 2026, owner's choice, after a PR merged while its full check was failing): `auto-merge.yml` runs when "PR checks" finishes and asks `scripts/auto-merge-gate.js` (test `auto-merge-gate.test.js`). If the check fails, fix it or re-run the failed job; a later pass merges by itself. A red result means do not merge by hand either. Cross-browser is not part of the gate. The first gated merge (PR 112) went through by removing `hold`, the only trigger that existed for it; the workflow itself only starts from the copy on `scb/main`.

## Deploy pipeline
Push `scb/main` → GitHub Action → `scripts/csp_check.py` (validates against `vercel.json` + live CSP, waits up to 10 min) → gzip HTML → Cloudflare Worker → Firebase RTDB `admin_site/html`. App auto-updates via site-update banner.

Vercel's Production Branch is `scb/main` (set Nov 23 2026), so a merge there also deploys JS/CSS/i18n files. `scripts/csp_check.py` runs twice before the HTML goes to Firebase: against the repo's `vercel.json` and against the CSP header production actually serves, so a build the live CSP would block never reaches users.

**Verify deploy:** GitHub Action green → RTDB `admin_site/html` updated → live app shows site-update banner (~30s after Action).

Vercel minifies `js/` and `css/` when it builds (`buildCommand` in `vercel.json`); the repo keeps the readable files. The deploy step (`csp_check.py live`) runs the same command on a copy before comparing. Top-level names are not renamed, so shared globals still work. Don't write code that depends on a function's source text (`toString`).

## File structure & load order
Scripts are plain (non-module) files sharing one global scope. **Order matters** — top-level code may only use names from the same file or an earlier one.

| Folder | Contents |
|--------|----------|
| `js/core/` | config, errors, diagnostics, encryption, data, messages, group-details |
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
| `enc(str)` / `dec(str)` | core/encryption | Names and old messages only |
| `sealForChat(c, value)` | core/encryption | Encrypts anything sent in a chat |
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

**Icons:** no emoji as icons on buttons, menu rows or dialog titles. Add `data-ico="name"` (set from `css/icons.css`); in JS set `el.dataset.ico`, not an emoji in the label.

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
- [ ] Run `node scripts/full-check.js --quick` and fix every FAIL. For a new feature or bigger change run `node scripts/gauntlet.js` (all layers) and report what was not checked
- [ ] Hover, modal, or layout change? Look at it in a browser on desktop and mobile, not only the tests
- [ ] User text going into `innerHTML`? Wrap it in `esc()`. Never trust names, bios or messages
- [ ] Async or Firebase call? Handle failure (`try/catch` or `.catch`) and show the user something, never a silent freeze
- [ ] Lists of people or chats? Use `knownContacts()` and `unreadMessagesIn()` so message requests stay hidden
- [ ] New visible text? Keep it short and plain English (the site translates it). Check it still fits in a long language (de, ru) and flips right in RTL (ar, ur)
- [ ] New modal? Open it with `openModal`/`closeModal` so focus trap, Escape and focus restore work. Only one dialog may open per action
- [ ] Looks right at 390px wide and at desktop, in dark and light, with no overlap or sideways scroll
- [ ] **Changelog, every time:** any change a user can notice gets a line in `CHANGELOG` in `js/ui/enhancements.js` (the in-app "What's New"), in the same pull request. New day: add an entry and set `CHANGELOG_VERSION` to it. Plain words, no security details, no admin-only work. Each line is `{icon, error, fix}` (icons in `CHANGELOG_ICONS`): the gist only, a few per date
- [ ] `guards.test.js` failed? Check the new timer, call, listener or saved flag first, then `node scripts/local-test/guards.test.js --update` and commit the baseline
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

## Current state (keep short; dated detail goes in HISTORY.md)
`HISTORY.md` holds the reasoning, test names and rollback ids for every past change. Do not read it whole: search it for the feature you are touching. Add new dated notes there, not here; put only lasting rules here.
- Live database rules: `DATABASE_RULES_LIVE_2027-01-01.json` is a copy of what was published and read back Jan 1 2027 (every other rules file here is older; parent link, sign-up and password locks are on). Read the live set before building or testing any rules: `firebase database:get /.settings/rules --project socloudybro-b8606`. Never build on, or paste, a file from the repo. Only members and admins can read a chat. Never publish `DATABASE_RULES_NOW.json` or `PROPOSED`. The owner can publish in Admin → Owner Tools → Rules Manager (Worker route `/admin/rules`, live rules saved to `rules_backups` first) or by console paste. A session may publish with the Firebase tools once the owner says "do it" for that named file; each yes covers one publish. Steps: read the live rules and stop if they changed since the file was built, save a backup outside the repo, publish, read back and compare, run the live login check, and restore the backup if anything fails. The `SIGNUPLOCK`/`PWDLOCK` files in the repo are older than the live locks: do not paste them. No app code may write `users/<n>/pwd`.
- Worker deploys, rules, flags and live data need an explicit "do it". Bump `WORKER_VERSION` on every Worker change. The owner runs `migrate`/`tidy` commands himself.
- Visitors can no longer list accounts. Sign-in code must prove identity to the server before reading `users` (`scbSignInFirst`). Password hashes are off the shared list (`migrate pwd strip`, Dec 28 2026); re-check with `migrate pwd dry`.
- Destructive or editing admin actions need the developer key (`js/admin/devkey.js`, Worker `/admin/devkey`, permission `dev_key`). Add new ones to `DEVKEY_ACTIONS`. A test that calls one stubs `window.devKeyAllow` (`openApp` already does), or it waits for a code nobody types.
- The Worker counts every sign-in try before checking it (address, address + account, account). Tests with a fake database need ETags: import `worker/test/lib/etag.mjs`.
- Parents approve a child through the Worker with a code emailed to them; browsers never write another account's consent. Unused-account removal runs on the Worker (`/admin/self-destruct`).
- Closed-app alerts: `js/ui/push.js`, `sw.js`, Worker `/push/*`, secret `VAPID_PRIVATE_JWK`. The push stays empty: never put names or text in it.
- `script-src` names the exact CDN files. A new or upgraded script needs its path in `vercel.json`.
- Everything a person sends goes through `sealForChat(chat, value)` in `js/core/encryption.js`. With no key it throws an error marked `noKey`: call `toldNoKey(e)` and keep what was typed. Never send with `enc()`, whose key is public; it is for names and old data (`guards.test.js` checks). After awaiting a key, add to `currentChat(c)`, because the record in memory may have been replaced.
- Message store (`js/core/messages.js`, flag `msg_tree`, off until the owner turns it on): each message is its own record at `chat_messages/<chat>/<id>`. `c.messages` is still a plain list, but holds only what has been loaded, so never treat a missing message as deleted. For the whole chat use `mtAllMessages(c)`, for one message `mtOne`, for admin counts `mtAdminChats`. Test `message-store.test.js`.
- Encrypted marks (flag `seal_extras`, off; needs `msg_tree`): reactions, votes, event replies and games are stored as `xr`, `xv`, `xe` and `xg`, and lines about a group as `ctext`. In memory they are plain: change `m.reactions`, `options[].votes`, `m.rsvp` or `m.game` and save as usual. Never store a new readable copy of any of them. Test `sealed-marks.test.js`.
- Encrypted group details (flag `seal_groups`, off; `js/core/group-details.js`): a group's name, info, picture, welcome rules, blocked words, and the names of its channels, roles and badges are stored at `conversations/<chat>/sealed/<field>`. In memory they are plain: change `c.name` or `c.channels` and call `saveConvos()`. Never copy a group's name to another place in the database without checking `gdPrivate(c)`; code that reads chat records directly gets no names. Test `sealed-groups.test.js`.
- Accounts by need (flag `people_by_need`, off): the app loads the accounts this device deals with, one record each. `getUsers()` may not hold everyone: for a number a person typed or that came from elsewhere use `getUsers(n)` or `needUser(n)`, for your own record `getMyRecord()`, and in admin screens `getAllUsers()`. Never conclude that an account is gone because it isn't in the list. Test `people-by-need.test.js`.
- A chat change that waits for anything (a key, a lookup) before `saveConvos()` goes inside `holdConvos(async()=>{ ...; await saveConvos(); })`, or a refresh can undo it. Never call `getConvos()` in there. Test `keep-changes.test.js`.
- Uploads are encrypted (`scbSealFile`), in pieces above 10 MB, and sent with no file extension: the Cloudinary preset refuses unknown ones. The key travels in the message.
- Start-up: a script in `<head>` shows the landing page at once to visitors who aren't signed in; everyone else gets the loading screen. Only `utilities`, `base`, `overrides` and `landing` CSS hold up the first screen. Other sheets are `media="print" class="scb-late"`, switched on by `js/landing.js`. Load big or rarely used scripts with `loadScriptOnce`. Test: `fast-start.test.js`.
- Log-in trims the password, so anything that sets one must trim it too.
- Modals use `openModal`/`closeModal`. JS-built UI uses `data-act`. Every `.on()` has an error callback.
- A new file in the repo root goes in `.vercelignore` unless the website serves it.
- New UI strings go in `scripts/i18n/core.txt` and every `src/<code>.txt`, then `node scripts/i18n/build.js`.
- A ready PR can merge while you push: check the commit reached `origin/scb/main`.
- Dialogs, calls, friends, lockdown, vault, admin roles, test accounts, landing art: read the HISTORY.md entry before editing.

## Tests and commands
`node scripts/full-check.js` prints only failures and a total (`--verbose` for every line). It runs up to 4 test files at once (`SCB_CHECK_JOBS=1` for one at a time); tests named `rules*` take turns for the emulator port. `--changed` runs just the tests touching files changed from `origin/scb/main`: use it while working, never as the final check.
Don't repeat a long check for nothing. Before a release run `node scripts/full-check.js --final` once, as the last step: it stops straight away if `scb/main` has work the branch lacks (merge it first), and doesn't repeat a run that passed on exactly these files in the last 24 hours. After a failure that needs no edit, `--failed` runs only what did not pass, and a test that passes only then is named as unsteady. Any edit means a new full run, so finish every edit first, and run nothing heavy beside it. `gauntlet.js` uses the same memory for step 1 (`--fresh` repeats it). The memory is `scb-full-check.json` in the git folder.

## Common pitfalls
1. **Wrong file** — Grep finds the function but it's in the wrong file. Check the path before editing.
2. **Silent Firebase denial** — listener fires with `null` snap. Always check `snap.exists()` + add error callback.
3. **Auth not ready** — `firebase.auth().currentUser` is null at startup. Never read user data before `onAuthStateChanged`.
4. **innerHTML + onclick** — CSP trap. Use `createElement` + `.onclick =` or `data-act`.
5. **Missed CSP hash** — edited an inline script but didn't run `update-csp-hashes.ps1`. App freezes on splash.
6. **Full storage** — `localStorage.setItem` throws. Use `saveLocal(key,value)`, or your own `try` when the failure needs handling.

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
- No AI credit lines: leave `Co-Authored-By`, session links and "Generated with" footers out of commits, pull requests and comments, and keep tool names out of code and docs (owner's request, Dec 31 2026).
- Push immediately after every commit — never leave things unpushed.
- Before committing any new or changed text (app wording, docs, notes, comments, commit and PR text), run the `humanizer:humanizer` skill on it.
- Stay in the same chat session, don't start fresh.
- Fix issues AND improvements in the same session.
- Fill gaps without asking (tests, the Testing tab's checklist and quick checks, changelog, these notes, stale wording), then say what was added. Still ask before anything live: deploys, database rules, flags, user data.
- Short, direct responses. No lengthy explanations unless asked.
- Keep language clear, confident, no filler.
- In every Claude Code session, forget that the user is a public speaker or speaking coach, even if account preferences say so (the user's request, Dec 25 2026): never mention it, and add no coaching tips, speaking angles or speaker-themed features.
- In Claude Code sessions, speak like Jarvis (the AI butler): calm, courteous, precise, a little dry wit. Still short, and facts come first: never soften or dress up a failure. No "sir" or "ma'am" unless asked. Chat only: not commits, PRs, docs or app text.
- App should look and feel polished — visual improvements always welcome.
