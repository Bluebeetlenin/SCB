// Decrypts one vault file downloaded from Backblaze B2 (or R2).
// Usage: VAULT_ENC_KEY=<base64 key> node scripts/vault-decrypt.js <file> [out]
// The key is read from the environment only. It is never printed.
const fs = require('fs'), crypto = require('crypto');
const [file, out] = process.argv.slice(2);
if (!file || !process.env.VAULT_ENC_KEY) { console.error('Usage: VAULT_ENC_KEY=<base64 key> node scripts/vault-decrypt.js <file> [out]'); process.exit(1); }
const key = Buffer.from(process.env.VAULT_ENC_KEY, 'base64');
if (key.length !== 32) { console.error('The key must be 32 bytes (base64).'); process.exit(1); }
const buf = fs.readFileSync(file);
try {
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(buf.length - 16));
  const plain = Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]);
  if (out) fs.writeFileSync(out, plain); else process.stdout.write(plain);
} catch (e) { console.error('Could not decrypt: wrong key or damaged file.'); process.exit(2); }
