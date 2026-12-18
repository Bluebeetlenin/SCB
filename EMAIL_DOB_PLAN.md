# Moving email and date of birth out of the public user list (plan)

Why: any signed-in session can read `users/*`, so every account's email and date of birth (including minors) can be read by any account. Strix and any attacker can see it.

Rule for every step: additive first, tested, then the next. Nothing is deleted from live data without Steve's "do it". Never publish `DATABASE_RULES_NOW.json` or `PROPOSED` (see CLAUDE.md).

## Steps
1. **Worker lookup (this PR).** `POST /login-lookup {email}` returns `{number}` or `{number:null}`; 30 per hour per IP. The app finds accounts by email through it when the email is not in the list (`scbFindUserByEmail` in `js/auth/login.js`: login, passkey login, add-email, signup duplicate check). No behaviour change yet.
2. **Read from the private record (built; app only, no live data change).** Saves also write `email` and `birthdate` to `users_private/<n>` (`registerOrUpdate`), login and `scbLoadPrivateProfile()` read my own back from it, the public record gets `bday` (month and day, no year) for friends' birthday notices, the parental approval list and the family link check use the age group (`accountTier`) instead of another account's birth date. Still to do for the migration: Admin shows email (`js/admin/tools.js`), and accounts made by a parent for a child (`js/safety/family-meetings.js`) and self-destructed accounts need their private copies written or cleared by the owner or the Worker (rules only let each account write its own private record).
   Original description: The app writes email and birthdate to `users_private/<n>` as well, and reads the user's own from there. Other places that show another user's email (Admin) or age (family, meetings) go through the Worker or use a non-sensitive field (`accountTier`, `isMinor`). Needs a list of the 37 birthdate uses and the 19 email uses.
3. **Migration (live data, needs "do it").** Copy `email` and `birthdate` into `users_private/<n>`, check every account, keep a backup (the owner download). Then remove them from `users/<n>`.
4. **Rules.** Optionally make `users/$uid/email` and `birthdate` unwritable by clients; add an `email_index` for fast lookup. Publish only with a console paste and "do it".
5. **Re-run Strix** or the exposure test: no email or date of birth is readable by another account.

## Known coupling to handle
- Parent approval rules read `users/<n>/parentEmail` (`parentalConsentStatus` rule). Moving `parentEmail` is a later step with a rules change.
- Legacy accounts keep `pwd` in `users`; the login flow reads the full record from the list.
- Admin panel shows email; owner and admins need a Worker route to read it.
