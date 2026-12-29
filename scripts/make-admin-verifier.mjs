// Usage: node scripts/make-admin-verifier.mjs "<new password>"
// Prints the value to paste into ADMIN_VERIFIER in src/data/mock/users.mock.ts.
// The password itself is never stored in the source code - only this salted PBKDF2 hash.
import { pbkdf2Sync } from 'node:crypto';

const ADMIN_USER_ID = '0f2a1001-7b4c-4c32-9a10-000000000001'; // must match users.mock.ts
const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/make-admin-verifier.mjs "<new password>"');
  process.exit(1);
}
console.log(pbkdf2Sync(password, ADMIN_USER_ID, 100000, 32, 'sha256').toString('hex'));
