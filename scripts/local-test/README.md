# Local test harness

Runs the real app in headless Chromium against an in-memory fake of Firebase. No network, no real data.

```bash
node scripts/local-test/audit-reads.js
```

It seeds three accounts and two chats, signs in as one user, and prints which database paths the client reads and what it can see. Before the database rules plan (`DATABASE_RULES_PLAN.md`) is done it shows the user downloading everyone's `totpSecret` and every chat.
