import { randomBytes, createHash } from "node:crypto";

export function generateToken() {
  return randomBytes(32).toString("hex");
}

// Tokens are single-use and only ever compared, never read back — store the
// hash, not the raw value, same reasoning as password hashing.
export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}
