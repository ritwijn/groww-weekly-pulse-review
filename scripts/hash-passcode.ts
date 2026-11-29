/**
 * Generates ADMIN_PASSCODE_HASH for an admin passcode.
 * Usage: npm run hash-passcode -- '<passcode>'
 */
import { hashPasscode } from "../lib/auth/crypto";

const passcode = process.argv[2];
if (!passcode || passcode.length < 12) {
  console.error("Usage: npm run hash-passcode -- '<passcode of at least 12 characters>'");
  process.exit(1);
}
console.log(hashPasscode(passcode));
