# SoCloudyBro — Claude context

Single-file chat app. All code lives in **`SoCloudyBro.html`** (~30K lines, ~1.8 MB).

## First thing every session
Push any unpushed commits immediately:
```bash
git push origin scb/main
```
`.claude/settings.json` grants `Bash(git push*)` so this runs without prompts.
Then verify the push landed: `git log --oneline origin/scb/main -3`

## Branches
- `scb/main` — production. Always push here for live changes.
- `claude/file-error-check-test-41ozdr` — dev/isolated changes only.
- Never force-push either branch. Never push to any other branch without explicit permission.

## Deploy pipeline
Push `scb/main` → GitHub Action → gzip HTML → Cloudflare Worker → Firebase RTDB `admin_site/html`.
App auto-updates via site-update banner. No Vercel redeploy needed for content changes.

**Verify a deploy worked:**
1. Check GitHub Actions tab — look for a green tick on the latest `scb/main` push
2. The live app should show a site-update banner within ~30 seconds of the Action completing
3. If the banner doesn't appear, check the Cloudflare Worker logs and the Firebase RTDB `admin_site/html` node

## Script blocks (critical)
| Block | Lines | Contents |
|-------|-------|----------|
| F (main) | 5535–28378 | All core functions |
| G | 28564–30164 | Privacy, slash palette, zero-retention |
| H | 30247–30272 | Cookie consent IIFE |

**Cross-block rule:** Top-level code in Block G runs after F, but bare name lookups can still throw `ReferenceError`. Always guard:
```js
const orig = typeof someFn === 'function' ? someFn : null;
```
Root cause of the splash-screen force-dismiss bug (fixed Nov 2026 — `onMsgInput` line 29820, `msgKeydown` line 29835).
Before adding any Block G code that calls a Block F function, search for the function definition first with Grep to confirm it exists in F.

## Key functions (Block F)
| Function | Line | Purpose |
|----------|------|---------|
| `scbErr(code, msg, detail)` | 5975 | Structured error creation |
| `selfHeal(code, err, opts)` | 6100 | Auto-recovery logic |
| `_logError(...)` | 6168 | Persistent error logging |
| `_runSCBChecks(onProgress)` | 6783 | Full diagnostics suite |
| `_tryUpgradeToCustomAuth(number, proof)` | 7013 | Auth upgrade flow |
| `registerOrUpdate(...)` | 8407 | User registration/profile write |
| `_bannerRow(id)` | 8843 | Add banner to `#top-banner-stack` |
| `enc(str)` / `dec(str)` | 7197/7216 | Message encryption/decryption |
| `ensureE2EKeypair()` | 7386 | E2E key generation/restore |
| `hashPassword(p, salt)` | 10915 | Single-round SHA-256 (legacy) |
| `hashPasswordV2(p, salt, iter)` | 10938 | PBKDF2-HMAC-SHA256, 210K iterations |
| `onMsgInput(el)` | 12699 | Message input handler |
| `msgKeydown(e)` | 12706 | Message key handler |
| `applySiteUpdate()` | 21044 | Apply Firebase-pushed HTML update |

## Error checking patterns
Before any Firebase read, verify the ref path and auth state:
```js
if (!firebase.auth().currentUser) return; // never read without auth
const ref = db.ref('users/' + number);
ref.once('value').then(snap => {
  if (!snap.exists()) { /* handle missing */ return; }
  // process snap.val()
}).catch(err => scbErr('FB_READ', 'read failed', err));
```

For `.on('value', cb)` listeners, always provide an error callback — 8 known listeners still missing one (lines 13455, 13551, 13582, 13857, 13926, 13974, 19585, 27612):
```js
ref.on('value', snap => { /* ... */ }, err => scbErr('FB_LISTEN', 'listener denied', err));
```

When catching async errors, always use `scbErr()` not raw `console.error()`:
```js
try { await something(); }
catch(e) { scbErr('CODE', 'what failed', e); throw e; }
```

## CSP
`vercel.json` has `Content-Security-Policy` with `unsafe-hashes` + 522 sha256 hashes for static `on*=` handlers.
Dynamic `onclick=` via `innerHTML` are NOT hashed → console spam.
**Rule:** always use `.onclick =` property or `addEventListener` in JS-built UI. Static HTML `onclick=` are fine.

**Before adding any new inline handler:** check if it needs a hash in `vercel.json`. Static handlers in the initial HTML are hashed at build time. Any dynamically-injected `onclick=` string will violate CSP.

## Banner system
`_bannerRow(id)` → adds row to `#top-banner-stack`. CSS classes:
- `.tbr-btn .tbr-btn-action` — primary action (white bg)
- `.tbr-btn .tbr-btn-ghost` — secondary (semi-transparent)
- `.tbr-dismiss` — ✕ close button
- `.tbr-progress` / `.tbr-progress-fill` — countdown bar

**Never** use `onclick=` strings in banner innerHTML. Always use `.onclick =` on created elements.
CSP fixes already done for: security-setup, site-update, edit-bar, key-change, birthday banners.

## Key CSS variables
`--accent:#5A52D5` · `--bg:#12161a` · `--surface:#1e252b` · `--danger:#d13438`
`--border2` · `--shadow-lg` · `--r-card:8px` · `--muted` · `--surface2`

## Firebase
Project: `socloudybro-b8606`. Owner: `bluebeetlenin01@gmail.com`. RTDB: `europe-west1`.
**Do NOT run destructive operations on live production Firebase data.**

Firebase RTDB structure (top-level nodes):
- `users/<number>` — user profiles
- `msgs/<roomId>/<msgId>` — messages
- `admin_site/html` — live HTML payload (deploy target)
- `admin_site/audit_log` — admin action log (ordered by push key, not `at`)

Auth flow: anonymous → bootstrap write → custom token upgrade → full profile write.
If a `.on()` or `.once()` call returns PERMISSION_DENIED silently, it's missing an error callback (see error checking patterns above).

## Testing & verification checklist
Before committing any change:
- [ ] Search for the function you're modifying — confirm you have the right block (F vs G)
- [ ] If Block G touches a Block F function, add `typeof` guard
- [ ] If adding a banner, use `.onclick =` not `onclick=` string
- [ ] If adding a Firebase listener, add error callback second arg
- [ ] If touching CSP-sensitive code, verify no new `onclick=` strings injected via innerHTML
- [ ] Run a quick manual test of the affected feature in browser before pushing

After pushing to `scb/main`:
- [ ] GitHub Action turns green within ~2 minutes
- [ ] Firebase RTDB `admin_site/html` node updates
- [ ] Live app shows site-update banner (or reload confirms change)

## Common pitfalls
1. **Wrong block** — editing a function you found via Grep but it has a duplicate in the other block. Always check line numbers against the block table above.
2. **Silent Firebase denial** — listener fires with `null` snap, not an error. Always check `snap.exists()` and add error callback.
3. **Shadow variables** — `enc`/`dec` are defined in both Block F and the Cloudflare Worker (lines ~100–200). Don't confuse them.
4. **Auth not ready** — `firebase.auth().currentUser` can be null at startup. Never access user data before `onAuthStateChanged` fires.
5. **innerHTML + onclick** — the classic CSP trap. Build elements with `document.createElement` and assign `.onclick` directly.

## User preferences (Emil)
- Push immediately after every commit — never leave things unpushed.
- Stay in the same chat session, don't start fresh.
- Fix issues AND make improvements in the same session.
- Short, direct responses. No lengthy explanations unless asked.
- App should look and feel polished — visual improvements always welcome.
- Public speaking coach — clear, confident language, no filler.
