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
