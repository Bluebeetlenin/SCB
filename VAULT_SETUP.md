# Lockdown data copy: Backblaze B2 setup (optional, no Cloudflare card)

The lockdown always seals the site first. The data copy then goes to the places you set up:
1. **Your own device** (always works, nothing to set up): the Owner Tools button "Download data copy".
2. **Backblaze B2** (optional, automatic): follow the steps below.

Nothing here is live until the Worker is deployed with Steve's "do it".

## One-time setup (about 10 minutes, you do these; I never see the keys)
1. Sign up at backblaze.com (B2 Cloud Storage). The first 10 GB is free. Check at signup whether they ask for a card.
2. **Buckets, Create a bucket**: name `scb-vault`, Files **Private**, Default encryption **Enable**, Object Lock off. Note the **Endpoint** shown on the bucket (like `s3.eu-central-003.backblazeb2.com`).
3. **Application Keys, Add a New Application Key**: name `scb-worker`, allow access to the `scb-vault` bucket only, type **Read and Write**. Copy the **keyID** and the **applicationKey** now (the key is shown once).
4. Make the encryption key (run on your own computer): `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. **Save it in your password manager. If you lose it, the copies cannot be read.**
5. Put the values in the Worker (each command asks you to paste the value):
   ```bash
   cd worker
   wrangler secret put B2_KEY_ID
   wrangler secret put B2_APP_KEY
   wrangler secret put VAULT_ENC_KEY
   ```
   Then add two plain variables in `worker/wrangler.toml` under `[vars]`: `B2_BUCKET = "scb-vault"` and `B2_ENDPOINT = "<your endpoint>"`. Optional: `B2_REGION` (the middle part of the endpoint, e.g. `eu-central-003`; it is guessed if left out).
6. Tell me "do it" and I deploy the Worker. Then run a test (below) before you trust it.

## Test it safely
Use a lockdown drill only when you are ready: Owner Tools, "Lock down", then check the bucket shows `vault/ld_<time>/...` objects and that "Bring back online" works. A drill signs everybody out, so pick a quiet moment. Nothing is deleted.

## Read a copy back
Download a file from the B2 website, then:
```bash
VAULT_ENC_KEY='<your key>' node scripts/vault-decrypt.js piece.json readable.json
```
Each piece holds one page of one database node. `manifest.json` (also encrypted) lists all pieces with checksums.

## Rollback
Remove the three secrets (`wrangler secret delete B2_KEY_ID` and so on): the vault then falls back to R2 if bound, or to the download only. Revoke the application key in Backblaze to cut access at once.
