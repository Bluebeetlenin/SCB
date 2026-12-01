# Database rules plan (draft for review)

Nothing here is published. Rules live in `SCB_CANONICAL_RULES` (`js/admin/tools.js`) and are pushed from the Firebase console or the admin panel. Review first, then publish.

Checked against the code on 2026-12-01.

## What is exposed today

| Path | Who can read | What it holds |
|------|--------------|---------------|
| `users/` | Any Firebase session, **including the free anonymous one every visitor gets** | Every account record: email, `parentEmail`, `googleSub`, `devices`, `passkeys`, `totpSecret`, `faceDescriptor` on old records, `adminAccess` |
| `conversations/` | Same | Every chat, including private DMs. Message text is encrypted in the app, but members, metadata, `wrappedKeys` and timing are readable |
| `reports/`, `spam_flags/`, `blacklist/` | Same | Who reported whom, device IDs, IPs |
| `presence/`, `reactions/`, `read_receipts/` | Same | Who is online, who reads what |

Already correct: `users_private/$uid` (owner only), `notifications/$uid` (owner only), `errors/` (admin only), `rate_limits/` (closed).

## Why it can't be closed with a rule edit alone

The client downloads whole nodes and filters locally:
- `getConvos()` reads all of `conversations/` (`js/core/data.js:978`) and the realtime watcher listens on the whole node (`js/ui/widgets.js:134`).
- Admin tools read all of `users/` (`js/admin/tools.js:881`, `:1007`).

Rules can only allow or deny a path. A rule that hides other people's chats would make those whole-node reads fail for everyone. So the client has to change first.

## Plan, in order

**Step 1 status:** the 2FA secret is done (behind the `private_secrets` flag, off by default). With the flag on: each account's secret moves to `users_private` the next time its owner signs in; new 2FA setups store it there; the 2FA screen no longer needs the secret on the device and instead asks the Worker, and **refuses the sign-in unless the Worker says it checked the code** (so the app fails closed if the Worker isn't enforcing). Do not turn `private_secrets` on until `ENFORCE_2FA` is deployed. Google ID, passkeys, devices and `parentEmail` are still in `users/`: login looks accounts up by them before anyone is signed in, so they need Worker lookups first.

**Step 1. Move secrets out of `users/` (client change, then data move).**
Move `totpSecret`, `googleSub`, `passkeys`, `devices` and `parentEmail` to `users_private/$uid`, the same way `pwd` and the message keys already moved. Delete leftover `faceDescriptor` values (biometric data) from live records. The code already clears them on login; a one-off cleanup covers accounts that never log in again. That is a production data change, so it needs your go-ahead.

**Finding while starting step 1: 2FA is only checked in the browser.**
`worker/worker.js` `handleMintToken` signs a user in on the password alone (or Google, passkey, or security answers). It never checks a 2FA code. The code check (`submit2faCode` in `js/auth/login.js`) runs afterwards in the browser, using `totpSecret` downloaded from the shared user list. Anyone who knows an account's password can call `/mint-token` directly and skip 2FA, and anyone signed in can read every user's `totpSecret`.
This means the secret can't just be moved to `users_private`: login would stop being able to check it. The fix is to check the code in the Worker:
1. `handleMintToken` reads `totpSecret`, `totpEnabled` and `trustedDevices` itself (the Worker uses the service account, so it can read anything) and, when 2FA is on and the device isn't trusted, requires a valid `totpCode`.
2. The client sends the code in the same request, and stops reading `totpSecret`.
3. Then `totpSecret` moves to `users_private` and the `users` read can be tightened.
**Built (off by default):** the Worker check (`checkTwoFactor` in `worker/worker.js`, switched on by the `ENFORCE_2FA` variable) and the app sending the code and its trusted-device token. Tests: `node worker/test/two-factor.test.mjs` (17 checks) and `node scripts/local-test/two-factor-client.test.js`. Known limits when enforcement is on: a 2FA user with no email on file can't finish the "add an email" screen before the code step (rare); the password hash upgrade is skipped for 2FA users until a later login; passkey and security-answer sign-ins are unchanged, as in the app today.
This needs a **Worker deploy** (Cloudflare), which I won't do. Old app versions that don't send a code would be refused until they update, so the order is: ship the client, let apps update, deploy the Worker, then move the field.

**Step 2. Per-user chat index (built, behind a flag, off by default).**
`user_convos/$uid/$convoKey: true` lists each user's chats. With the `convo_index` feature flag on, the app reads that list and loads only those chats, and watches only those chats. Details:
- With the flag off, behaviour is unchanged.
- Empty index, network trouble, or any unexpected error: the app falls back to the old whole-tree read, so no chat can go missing.
- A chat the rules refuse (you left the group): skipped, and the stale entry is removed from your own list.
- Saving a chat adds new members to their index. This is a separate write that is allowed to fail, so a refused index write never loses a message.
- Each client fills in its own index once per session after a full read (self-backfill), so no admin migration is needed.
- Tests: `node scripts/local-test/convo-index.test.js` (17 checks against a fake Firebase).
- Roll out: ship the code, let everyone's app update and backfill, publish the `user_convos` rule, turn the flag on, check, then do step 3. Chats that old, not-yet-updated apps create won't be indexed until a member opens them in a new app, which is why step 3 comes last.

**Step 3. Tighten the rules (this file's draft, publish last).**

```jsonc
"users": {
  // public profile only after step 1; anonymous sessions can still look up a number at sign-up
  ".read": "auth != null",
  ".indexOn": ["number", "linkedSoCloudyBro", "lastSeen", "createdAt", "online"]
},
"conversations": {
  // no node-level read: nobody can list every chat
  ".write": "auth != null && auth.token.firebase.sign_in_provider == 'custom'",
  "$convoId": {
    ".read": "auth.token.firebase.sign_in_provider == 'custom' && data.child('memberSet').child(auth.token.number).exists()",
    ".write": "!data.exists() || !data.child('memberSet').exists() || data.child('memberSet').child(auth.token.number).exists()"
  }
},
"invite_codes": {
  // no node-level read: a code can be looked up one at a time but never listed
  "$code": {
    ".read": "auth.token.firebase.sign_in_provider == 'custom'",
    // a member of the server the entry points to can create/replace/remove it;
    // an existing code can't be pointed at a different server
    ".write": "auth.token.firebase.sign_in_provider == 'custom' && ((!data.exists() && root.child('conversations').child(newData.child('key').val()).child('memberSet').child(auth.token.number).exists()) || (data.exists() && root.child('conversations').child(data.child('key').val()).child('memberSet').child(auth.token.number).exists() && (!newData.exists() || newData.child('key').val() == data.child('key').val())))"
  }
},
"user_convos": {
  "$uid": {
    ".read": "auth.token.number == $uid",
    // you can always write your own list; a chat member can add someone to a chat they are in
    "$convoKey": {
      ".write": "auth.token.number == $uid || auth.token.number == '2015' || root.child('conversations').child($convoKey).child('memberSet').child(auth.token.number).exists()"
    }
  }
},
"reports":    { ".read": "<admin only, same expression as errors/>" },
"spam_flags": { ".read": "<admin only>" },
"blacklist":  { ".read": "<admin only>" }   // after the Worker routes are deployed and apps have updated
```

**Public servers (answered while building):** there is no public server browsing in the app. The only way a non-member reaches a server is typing its invite code, and the app found it by downloading every chat, including every server's invite code. Now `invite_codes/<CODE>` holds just the server key, name, issue time, expiry and max uses. Joining reads one code (with the `convo_index` flag on) and writes only its own `joinRequests/<number>`. Admins list their servers' codes when they create or regenerate one and once per session (self-backfill). Tests: `node scripts/local-test/invite-index.test.js` (19 checks).

Remaining before step 3:
1. ~~Blacklist~~ **Done (works without a flag):** the Worker has `/blacklist-check` (yes/no about the caller's own device and IP, taken from Cloudflare's header) and `/blacklist-add` (5 per hour per IP). The app tries them first and falls back to the direct read, so it works before the Worker is deployed. After the Worker is deployed and apps have updated, `blacklist/` can become admin-read-only. Tests: `node worker/test/blacklist.test.mjs` (14) and `node scripts/local-test/blacklist-client.test.js` (10).
2. `reports/`, `spam_flags/`, `presence/`, `read_receipts/` and `reactions/` are still readable by any session; each needs the same check for what the client reads.
3. The `max uses` counter was never saved by the join flow (it only changed locally); that is unchanged, so max-uses is not enforced yet.

## Face sign-in

Already removed (commit `7272fb9`, replaced by passkeys). The remaining mentions are deliberate cleanup of old data (`js/auth/login.js:638-663`, `js/core/data.js:735`, `js/privacy.js:467`). The one gap is old `faceDescriptor` values still on live records (step 1). `ROADMAP.md` still lists "face login" as shipped; it should say passkeys only.

## Test checklist before each step goes live

Log in with two accounts and check: send a DM, open a group, join a public server, make a call, sign up a new account, reload while logged in and confirm `firebase.database().ref('.info/connected')` is `true`. Keep the old rules in the console history so you can roll back.
