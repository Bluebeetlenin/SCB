# Password hash off the public user list: plan (Dec 19 2026)

**Status: plan only. Nothing here is built or run. Every live step needs Steve's "do it".**

## The problem
Older accounts keep `pwd` (a salted hash) on `users/<n>`. Every signed-in session can read that list, so anyone can copy the hashes and try to crack them offline. Newer accounts have no public `pwd`; the server checks their password (`checkPasswordWithServer`, `/mint-token`). The app already writes a private copy: `registerOrUpdate` mirrors `pwd` to `users_private/<n>/pwd` (`js/core/data.js` ~982), and login upgrades old hashes to the current format.

Not a problem (checked): `invite_codes` and `user_convos` are only used behind the `convo_index` flag (off). With the flag off the app does not read them and its writes are refused harmlessly. They belong to the staged `convo_index` rollout in `DATABASE_RULES_PLAN.md`.

## Where the app still reads or writes the public `pwd` (must change first)
| Place | What it does | Change |
|---|---|---|
| `js/auth/login.js` ~904 | verifies the typed password against `user.pwd` when present, else asks the Worker | use the Worker check always once the strip is done (it already exists) |
| `js/auth/login.js` ~942-951 | upgrades an old hash and WRITES it back to `users/<n>/pwd` | write the private copy only |
| `js/auth/login.js` ~1393, `sign-in.js` ~323 | passkey login and Google sign-in reuse `user.pwd` as `pwdToStore` | read it from the private record after the token upgrade (like `scbHydrateUserPrivate`) |
| `js/auth/login.js` ~1470, ~1737 | change password checks `!me.pwd \|\| verifyPassword(cur, me.pwd)`: an EMPTY `me.pwd` would skip the check | after the move, check the current password with the Worker, never skip on empty |
| `js/safety/family-meetings.js` ~522 | verifies a parent's password against `parent.pwd` | Worker check |
| `js/core/data.js` ~917+ | profile save may write `pwd` to the public record | never include `pwd` in the public payload |
| `worker/worker.js` ~673-683 | reads private `pwd` only for accounts created since `PRIVATE_PASSWORDS_SINCE` and only when the public one is missing | read private first for every account |

## Steps
1. **App first (no live change).** Make all the places above work with no public `pwd`. Add tests (login by number and email, passkey, Google, change password, parent check, all with a stripped record). Ship through the normal PR flow.
2. **Worker (needs "do it", same route as before).** Private-first password read for every account; new owner-only mode in `/migrate` (or a sibling route): `pwd-dry` (counts only), `pwd-copy` (never overwrites), `pwd-strip` (refuses unless 0 missing and 0 differing), `pwd-restore`. Answers never contain a hash. Command box: `migrate pwd dry|copy|strip|restore`, owner only, confirm on strip.
3. **Run it (each needs "do it"):** data copy saved first, then dry, copy, live login check on a normal account, a 2FA account and a passkey account, then strip.
4. **Rules (needs "do it" and a console paste):** refuse client writes of `pwd` on `users/<n>`; keep `users_private/<n>/pwd` owner and Worker only.
5. **Re-verify:** counts show 0 public hashes; repeat the strip after about 1 hour and 1 day; `live-pii-check.js` extended to count `pwd`.

## Risks
- A missed reader of `user.pwd` means someone cannot log in or the change-password check is skipped. Hence step 1 first, with the stripped-record tests, and `migrate pwd restore` as the undo.
- Strip makes one Worker subrequest per account: batch the writes before the account count grows (cap 50 on the free plan).
- Old cached pages can write the field back: repeat the strip after an hour and a day.

## After this, in the Strix notes
Remove "public password hashes" from the known list.

---

# Step 2 in detail: the Worker (planned Dec 19 2026, nothing built)

## What the code does today (checked in `worker/worker.js`)
- `addPrivatePassword` (called from `/mint-token` ~227 and `/hash-params` ~707) reads `users_private/<n>/pwd` only when the public record has no `pwd` AND the account was created since `PRIVATE_PASSWORDS_SINCE` (Oct 12 2026). The public hash always wins.
- Nothing else in the Worker reads a password hash (the migrate code reads whole records but never returns a hash).

## Why the date gate exists (the one real risk)
The rules let any signed-in session CREATE `users_private/<n>/pwd` when that node does not exist yet (sign-up bootstrap). If the Worker trusted a private hash for an old account that has none, an attacker could plant a hash of their own password for a victim's number and sign in as them. So: **never trust a private hash that was not put there by the migration.**

## Design
1. **Marker the clients cannot write.** The migration writes `migration/pwd_moved/<n>: true` (the `migration` node has no client rule, so the catch-all denies clients). `addPrivatePassword` also reads the private hash for an account when its marker is set, in addition to the existing newer-than-Oct-12 case. Public hash still wins while it exists.
2. **New route `POST /migrate/pwd`** (owner only, same guard as `/migrate/email-dob`), modes:
   - `dry`: counts only. Accounts, with a public hash, with a private hash, missing a private copy, differing (both present and not equal), already marked. Never returns a hash.
   - `copy`: for each account with a public hash and no private hash, write the private copy and read it back; never overwrites. Sets the marker only after the read-back matches.
   - `strip`: refuses with 409 unless missing = 0 and differing = 0. Then ONE multi-path update that, per account, sets the marker and removes the public `pwd` (marker first in the same request, so there is no moment with neither).
   - `restore`: puts the public hash back from the private copy where it is missing. The undo.
3. **Batching.** All writes in `copy`/`strip`/`restore` go out as a single multi-path `PATCH` to the database root, so the subrequest count stays constant as accounts grow (the free plan allows 50 per call; the email strip already needed a re-run at 13 accounts). Reads: `users` and `users_private` once each.
4. **Version** `WORKER_VERSION = '2026-12-19-pwd-1'`. Rollback = `2026-12-18-migrate-2`.
5. **Command box:** `migrate pwd dry|copy|strip|restore` (owner only, confirm on strip and restore), same style as `migrate`, in `js/admin/testing.js`. Output shows counts only.

## Tests to write first
- `worker/test/migrate-pwd.test.mjs`: owner only; dry counts; copy never overwrites; marker only after read-back; strip refuses on missing or differing; strip is one request; restore undoes it; no answer contains a hash.
- Worker login test: with the marker set and no public hash, the private hash verifies; WITHOUT the marker and an old account, a planted private hash is NOT trusted (the attack above); a new-account private hash still works.
- `migrate-command.test.js`: the new subcommands, confirms, owner only.

## Order of work and approvals
1. Build and test (no live change; PR merges itself; the Worker file in the repo changes but is not deployed).
2. **"do it" #1:** deploy the Worker (Cloudflare API: fetch live script, apply hunks, check SHA-256 equals `worker/worker.js`, keep secrets). Behaviour is unchanged until a marker exists, so this is safe on its own.
3. Owner runs `migrate pwd dry`, then **"do it" #2:** `migrate pwd copy` (after a data copy is saved), then `dry` again (expect 0 missing, 0 differing).
4. Live login checks on a normal account, the 2FA account (#2015), a passkey account and the test account.
5. **"do it" #3:** `migrate pwd strip`; repeat the live login checks; `live-pii-check.js` extended to count readable `pwd` fields (expect 0).
6. Repeat the strip after about 1 hour and 1 day (old cached pages can write the hash back; step 1 stops the app doing it, but old tabs may).
7. Rules step (needs "do it" and a console paste): refuse client writes of `pwd` on `users/<n>`.

## Not covered by this step
- Someone who already copied the hashes can still crack them offline: the strip stops further exposure, it does not undo it. Anyone with a weak password should change it. Say so in the owner notes.
- The sign-up bootstrap rule (create `users_private/<n>/pwd` when absent) stays; the marker is what keeps it from being abused.
