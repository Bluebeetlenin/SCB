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

**Step 1. Move secrets out of `users/` (client change, then data move).**
Move `totpSecret`, `googleSub`, `passkeys`, `devices` and `parentEmail` to `users_private/$uid`, the same way `pwd` and the message keys already moved. Delete leftover `faceDescriptor` values (biometric data) from live records. The code already clears them on login; a one-off cleanup covers accounts that never log in again. That is a production data change, so it needs your go-ahead.

**Step 2. Per-user chat index (client change).**
Add `user_convos/$uid/$convoKey: true`, written when a member is added. The client then loads only its own chats (`conversations/$key`) and watches `user_convos/$uid`. `memberSet` already exists on every chat, so the rule can check it.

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
    ".read": "auth.token.firebase.sign_in_provider == 'custom' && (data.child('memberSet').child(auth.token.number).exists() || data.child('public').val() == true)",
    ".write": "!data.exists() || !data.child('memberSet').exists() || data.child('memberSet').child(auth.token.number).exists()"
  }
},
"user_convos": {
  "$uid": {
    ".read": "auth.token.number == $uid",
    ".write": "auth.token.number == $uid || auth.token.number == '2015'"
  }
},
"reports":    { ".read": "<admin only, same expression as errors/>" },
"spam_flags": { ".read": "<admin only>" },
"blacklist":  { ".read": "<admin only>" }   // sign-up check must move to the Worker first
```

Open questions for you:
1. Discoverable public servers: should non-members be able to read them? The draft allows `public == true`; the flag name needs confirming against how public servers are stored.
2. The underage sign-up check reads `blacklist/` from the client (`js/auth/account.js:540`). Closing it needs a small Worker route.
3. Group chats that are read before a user is a member (join requests) need a check once step 2 is built.

## Face sign-in

Already removed (commit `7272fb9`, replaced by passkeys). The remaining mentions are deliberate cleanup of old data (`js/auth/login.js:638-663`, `js/core/data.js:735`, `js/privacy.js:467`). The one gap is old `faceDescriptor` values still on live records (step 1). `ROADMAP.md` still lists "face login" as shipped; it should say passkeys only.

## Test checklist before each step goes live

Log in with two accounts and check: send a DM, open a group, join a public server, make a call, sign up a new account, reload while logged in and confirm `firebase.database().ref('.info/connected')` is `true`. Keep the old rules in the console history so you can roll back.
