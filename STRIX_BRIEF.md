# SCB pentest brief (for Strix scan context)

**Product:** SCB (shown to users as SoCloudyBro), a plain-HTML/JS chat app: 1:1 chats, groups, calls and meetings (LiveKit), games, profiles, an admin panel. Users have a numeric account number. Includes minors (parental consent flow). No payments.
**Stack:** static site on Vercel (`SoCloudyBro.html`, `js/`, `css/`), Firebase Realtime Database + Auth (project `socloudybro-b8606`, europe-west1), one Cloudflare Worker (`worker/worker.js`, name `socloudybro-firebase-rules`) that mints custom auth tokens, checks 2FA/bans, sends email, proxies Giphy and LiveKit tokens.
**Targets:** use a Vercel PREVIEW URL (not production). Production is `socloudybro.vercel.app`. Do not test Google, Firebase, Cloudflare or Vercel infrastructure itself, only our resources.

## Auth
- Sign-in by account number + password (PBKDF2 hashed in the browser, verified by the Worker `/mint-token`, which returns a Firebase custom token). Also Google sign-in, email, 2FA code and 10 single-use backup codes, passkeys.
- Anonymous Firebase sessions exist before login (sign-up bootstrap).
- Messages are encrypted client-side (`enc()`/`dec()`); reply quotes too.

## Roles and boundaries
| Role | Can | Must NOT |
|---|---|---|
| Anonymous session | bootstrap sign-up writes only | read chats, profiles' private data, admin data |
| Normal user | read/write own profile, own private record, chats they are a member of | read or write other users' private records or other people's chats; become admin |
| Under-18 / child | same, plus parental controls | bypass parental consent |
| Admin (`adminAccess`, may expire) | moderation, reports, bans | change owner data, grant themselves more |
| Owner (#2015) | everything, lockdown | n/a |
Tenant boundary = a chat/group (`conversations/<id>`, `memberSet`). Another user's chat must be unreadable/unwritable.

## Riskiest areas (test first)
1. Database rules: can any signed-in session read other users' email/DOB, write or wipe chats, escalate to admin, squat unused account numbers?
2. Worker routes: `/mint-token` (enumeration, brute force, lockout), `/security-incident`, `/lockdown/*` (must be owner-only), `/claude-deploy`, `/giphy`, CORS.
3. File uploads and message content: script/HTML/SVG/EXE disguised as images, XSS in names, bios, messages (content guard blocks many; try to bypass).
4. Admin panel access control and CSP bypass.
5. Parental consent and age checks.

## Known, already-handled (do not report as new)
- Login returns one message for unknown number or wrong password (anti-enumeration).
- Ban matching v2 is on. 2FA enforcement is on.
- Emergency lockdown and content guard are built; the Worker and the lockdown database rules are NOT live yet, so do not test lockdown until told.

## Test accounts
The owner creates them in Admin, Owner tools (Experimental mode), numbers 9000 to 9899, flagged `testAccount`. Make at least two per role (normal, teen, child, elderly) so user-to-user access can be tested. Never test with the owner account (#2015) or any real user's data.
