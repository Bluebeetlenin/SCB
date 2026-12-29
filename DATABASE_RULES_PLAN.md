# Database hardening: rollout notes

The detailed analysis, draft rules and findings are kept out of this public repository on purpose. Ask the owner for the private notes.

## What is built (all off by default, or with a fallback)

| Piece | Switch | Tests |
|-------|--------|-------|
| Load only a user's own chats | `convo_index` feature flag | `node scripts/local-test/convo-index.test.js` |
| Member-only chat reading, two stages built from the live rules (Dec 25 2026) | `DATABASE_RULES_CANDIDATE_CONVOINDEX.json` (adds the chat index, takes nothing away), then `DATABASE_RULES_CANDIDATE_CONVO.json` (members and admins only); `node scripts/build-candidate-convo-rules.js` | `node scripts/local-test/rules-candidate-convo.test.js` (emulator). PUBLISHED, both stages (CONVO confirmed live Dec 28 2026) |
| Rules candidate: the admin branch of `users/$uid.write` can no longer touch `adminAccess` or `pwd`, closing a self-escalation-to-owner / owner-password-takeover hole any admin level has today (found Dec 21 2026) | `DATABASE_RULES_CANDIDATE_ADMIN.json`, built by `node scripts/build-candidate-admin-rules.js` from the live-reads candidate | `node scripts/local-test/rules-candidate-admin.test.js` (emulator). NOT published — no migration needed, just Steve's "do it" |
| Rules candidate: a plain anonymous session (no sign-up) can no longer read `conversations`, `calls`, `voice`, `races`, `syntax_meetings`, `feedback`, `invites`, `leaderboards`, `presence`, `user_stats`, `read_receipts` or `updates` (found Dec 21 2026) | `DATABASE_RULES_CANDIDATE_NOANON.json`, built by `node scripts/build-candidate-noanon-rules.js`, chained from `CANDIDATE_ADMIN.json` | `node scripts/local-test/rules-candidate-noanon.test.js` (emulator). NOT published — no migration needed, just Steve's "do it". Does not touch `users`/`admin_site` (still need an anonymous read for sign-up and the update banner) or scope `conversations` to members (that's `CANDIDATE_CONVO` above) |
| Account sign-up bootstrap (number + password hash) moved from a direct anonymous client write to a Worker route with its own admin access, closing a hole where anyone could squat any free number ahead of its real owner (found Dec 21 2026) | Worker `POST /signup/bootstrap`, version `2026-12-21-signup-bootstrap-1` — built, NOT deployed | `node worker/test/signup-bootstrap.test.mjs`. Client already calls it (`_signupBootstrap()` in `js/core/encryption.js`, called from `signUp()` in `js/auth/account.js`) — the old client-writable rule exceptions on `users/$uid` and `users_private/$uid` stay in the rules for now (removing them is a separate, later rules step, once the Worker route is live and confirmed working) |
| Look up invite codes through a small index | `convo_index` feature flag | `node scripts/local-test/invite-index.test.js` |
| Two-factor codes checked in the Worker (each code works once) | `ENFORCE_2FA` Worker variable | `node worker/test/two-factor.test.mjs`, `node scripts/local-test/two-factor-client.test.js` |
| Two-factor secret moved to the owner-only area | `private_secrets` feature flag | `node scripts/local-test/two-factor-client.test.js` |
| Underage sign-up blacklist checked by the Worker | none (falls back to the old read) | `node worker/test/blacklist.test.mjs`, `node scripts/local-test/blacklist-client.test.js` |
| Mass-report detection moved into the Worker (the browser no longer needs to read reports) | none (falls back to the old check) | `node worker/test/mass-report.test.mjs`, `node scripts/local-test/mass-report-client.test.js` |
| Optional retention for underage sign-up blocks | `BLACKLIST_TTL_DAYS` Worker variable (unset keeps them forever) | `node worker/test/blacklist.test.mjs` |
| Parent/guardian email moved to the owner-only area; the Worker finds pending children and records approvals | `private_parent_email` feature flag | `node worker/test/parent-approval.test.mjs`, `node scripts/local-test/parent-email.test.js` |
| Owner tool: move existing parent emails (Admin → Danger Zone), only runs with the flag on | none, owner clicks it | `node scripts/local-test/parent-email.test.js` |
| Device lists and remote sign-out records moved to the owner-only area | `private_devices` feature flag | `node scripts/local-test/devices.test.js` |
| Owner tool: move existing device lists (Admin → Danger Zone), only runs with the flag on; run it only after every device has updated | none, owner clicks it | `node scripts/local-test/devices.test.js` |
| Passkey lists moved to the owner-only area; the Worker reads them at sign-in and the sign-in screen asks it only for credential ids | `private_passkeys` feature flag (deploy the Worker first) | `node worker/test/passkeys.test.mjs`, `node scripts/local-test/passkeys.test.js` |
| Owner tool: move existing passkey lists (Admin → Danger Zone), only runs with the flag on | none, owner clicks it | `node scripts/local-test/passkeys.test.js` |
| Owner tool: remove old face sign-in data from accounts (Admin → Danger Zone → "Remove old face sign-in data"; counts, asks, then removes only the face fields) | none, owner clicks it | `node scripts/local-test/face-data-cleanup.test.js` |

## Order

1. Merge and ship the app. Let every device update.
2. Deploy the Worker.
3. Set `ENFORCE_2FA` to `"1"` and deploy the Worker again.
4. Turn on `private_secrets`, `private_parent_email`, `private_devices`, `private_passkeys`, then `convo_index`, one at a time, checking sign-in and chat after each.
5. Only then change the database rules (a separate, reviewed step).

Never turn `private_secrets` on before step 3.

## Hidden account list (Dec 26 2026)
DONE: published Dec 26. Visitor reads of `users` answer 401; the live login check passed.
1. Merge the app change (it works under the old rules too).
2. DONE Dec 26: Worker `2026-12-26-hidden-accounts-1` is live (`/health` shows it).
3. Console: paste `DATABASE_RULES_CANDIDATE_HIDELIST.json`, Publish.
4. Check in a private window: log in by number, by email, with Google, and with a 2FA account. Signed out, `users.json` must be refused.

Undo: paste `DATABASE_RULES_CANDIDATE_FRIENDS.json`. In the member-only chats steps below, the undo for step 2 is now HIDELIST, not FRIENDS.

## Member-only chats

Closes: any signed-in account can read every chat. Each step needs the owner's "do it". Stop if a step misbehaves.

1. Ship the app change and let every device reload (older pages do not fill the index).
2. Console: paste `DATABASE_RULES_CANDIDATE_CONVOINDEX.json`, Publish. Nothing changes for users.
3. Owner, Admin → Testing: `tidy member-index`. The message must end with chat list and invite code counts and "Errors: 0".
4. Admin dashboard → feature flags: add `convo_index` and tick it (devices pick it up when they reload). Check: open a chat, make a group, join a server by code.
5. Run `tidy member-index` again after a day.
6. Console: paste `DATABASE_RULES_CANDIDATE_CONVO.json`, Publish. Check as a normal user and as a new account.

Undo: step 6, paste CONVOINDEX again; step 4, turn the flag off (only while the tree is still readable); step 2, paste `DATABASE_RULES_CANDIDATE_FRIENDS.json`.

Warning: `SIGNUPLOCK` and `PWDLOCK` are built from FRIENDS. Pasting either after step 2 would undo these stages; rebuild them on top of CONVO first.

Still readable afterwards: chats with no member set, and every chat for the owner and admins whose permissions cover reports, groups, overview or exports.

## Step 0: harden what needs no migration (Dec 18 2026)

`DATABASE_RULES_NOW.json` = today's live rules plus the fixes that need no data move. Built by `node scripts/build-proposed-rules.js`, attacked and checked by `node scripts/local-test/rules-attack.test.js` (emulator). It closes: anonymous reads of invites, audit log, ban settings, calls, reports, spam flags, presence and feedback; forged notifications; calls written by people outside the call; whole-node wipes of calls, voice, races, meetings, feedback and errors; feedback posted as someone else or at any size; edits to feedback and error logs; unused nodes (polls, pins, reactions, invites, leaderboards, stats, read receipts, presence). The app reads only `admin_site/html` and `/note` for the update banner (js/admin/panel.js), so a visitor never needs the rest of `admin_site`.

Publish order: ship the app, let every device update (older pages read the whole `admin_site` node and would miss the update banner), then publish `DATABASE_RULES_NOW.json`. Needs the owner's explicit "do it". Rollback: the previous rules (`SCB_CANONICAL_RULES` in `js/admin/tools.js`).

Still open until the staged steps below: `users` is readable by every session (sign-up checks numbers and the app loads the whole table, so email and date of birth are exposed until they move to the owner-only area), `conversations` node-level read and write (needs `convo_index`, then `DATABASE_RULES_PROPOSED.json`), anonymous creation of `users` and `users_private` rows for unused numbers (sign-up bootstrap), `reserved_numbers` readable at sign-up.

## Not done

Draft database rules have not been tested against the real rules engine and have not been published. Do not publish rules without testing them first.

## Lockdown nodes (Dec 18 2026)
Both rule files now carry the lockdown switch: every read and write is allowed only while `lockdown/active` is not true, or for owner #2015. New nodes: `lockdown` (anyone reads, owner writes), `lockdown_private` and `security_incidents` (owner reads), `security_alert` (owner reads). Publish only with Steve's "do it", after the Worker with the lockdown routes is deployed and the R2 bucket `scb-vault` exists. Test: `node scripts/local-test/rules-lockdown.test.js`.

## Update Dec 18 2026: publish THIS file
The live rules were copied from the Firebase console (`DATABASE_RULES_LIVE_2026-12-18.json`). They differ from the repo's older "current" model, so `DATABASE_RULES_NOW.json` and `DATABASE_RULES_PROPOSED.json` must NOT be published (they would re-open the chat-write hole and loosen `users_private` creation). Publish `DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json`: the live rules with only the lockdown check added to every rule and four new nodes. Rollback: paste `DATABASE_RULES_LIVE_2026-12-18.json`.
