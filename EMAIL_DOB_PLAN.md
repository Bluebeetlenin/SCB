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

# Step 3 plan: the live migration (written Dec 18 2026, nothing run yet)

Goal: after this step no account's email or birth date is readable by another account. Nothing is deleted without a copy, and every stage can be undone.

## What exists now
- Step 1 live: Worker `/login-lookup`. Step 2 live: saves write a private copy; login reads my own from it; public `bday` (MM-DD).
- Every account gets a private copy the next time it saves. Accounts that have not saved since, and some special accounts, will not have one yet. That is what the migration fills in.

## Gaps to close first (each its own PR, none touches live data)
1. **Stop writing email and birth date to the public record** (`registerOrUpdate` payload, sign-up). Otherwise a save puts them back after the strip. Old cached app versions will still do it until they reload; the final strip is run twice for that reason.
2. **Parent-made child accounts** (`js/safety/family-meetings.js`): the parent cannot write the child's private record under the live rules. Add a Worker route the parent calls (checks the caller is the linked adult), or the Worker writes it. Minors' dates of birth must not stay public.
3. **Admin shows email** (`js/admin/tools.js`): add an owner and delegated-admin Worker route that reads one account's private email and logs the lookup to the audit log.
4. **Self-destructed or deleted accounts**: the Worker clears their private email and birth date (clients cannot write other accounts' private records).
5. **Worker migration route** `POST /migrate/email-dob`, owner only (#2015), paged with a cursor like `/lockdown/export`:
   - `dry`: read only. Returns counts, never values: accounts with email, with birth date, already copied, differing private copy (conflict), no private record, deleted, test accounts.
   - `copy`: for each account with a public value and no private value, write `users_private/<n>/email` and `birthdate`, add `users/<n>/bday` if missing, read it back to check. Never overwrites a private value that differs; lists those numbers as conflicts for the owner.
   - `strip`: refuses to run unless the last `dry` shows 0 missing and 0 conflicts. Removes `email` and `birthdate` from `users/<n>`. Writes `migration/email_dob` with the counts and time.
   - `restore`: copies private values back into `users/<n>` (the undo).
   - Tests with a fake database: idempotent, no overwrite, refuses to strip early, restore round-trips, non-owner gets 403.

## The run (needs Steve's explicit "do it" at each arrow)
1. Owner downloads the data copy (Owner Tools → Download data copy) and keeps the file. Required.
2. Deploy the Worker with the new routes (same checked upload as before).
3. `dry`. Report the counts. Stop if anything looks wrong.
4. `copy`. Run `dry` again: expect 0 missing, 0 conflicts.
5. A quiet time: `strip`. Then run it again an hour later, then a day later (old cached app versions can write them back).
6. Verify with a live probe: sign in as a test account (9003) and read `users`; fail if any `email` or `birthdate` is present (`scripts/local-test/live-pii-check.js`, to be written; credentials from env, never printed). Re-run the exposure and login checks.
7. Only then step 4: rules that refuse client writes of those two fields (after the grace period), published by Steve with a console paste.

## Risks and how each is covered
- Login by email for old cached clients stops working after the strip: they get the site-update banner; Worker lookup is live since Dec 18.
- A save from an old client re-adds the fields: repeated strip, then the rules in step 4.
- Birthday notices: use `bday` (month and day only, public by design).
- Parental flows that read another account's birth date: already moved to the age group in step 2. Parent email (`parentEmail`) is a separate later step because the consent rules read it.
- Rollback: `restore`, or paste the data copy back (owner only, offline).

## What I will not do
Run `copy` or `strip` without the backup file confirmed and a fresh "do it", touch #2015 or other real accounts' values in any output, print any email or date, or publish rules.
