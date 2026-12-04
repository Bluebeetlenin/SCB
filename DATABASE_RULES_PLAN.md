# Database hardening: rollout notes

The detailed analysis, draft rules and findings are kept out of this public repository on purpose. Ask the owner for the private notes.

## What is built (all off by default, or with a fallback)

| Piece | Switch | Tests |
|-------|--------|-------|
| Load only a user's own chats | `convo_index` feature flag | `node scripts/local-test/convo-index.test.js` |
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

## Not done

Draft database rules have not been tested against the real rules engine and have not been published. Do not publish rules without testing them first.
