// Single normalization point for email addresses — every route that writes
// or looks up `users.email` runs the input through here first.
//
// In practice an address identifies one mailbox regardless of case (the
// domain is case-insensitive per RFC 5321, and every relevant provider
// treats the local part that way too), but `users.email` is a plain `text`
// column under a case-sensitive btree unique index. Without a canonical
// form on write, "Test@example.com" and "test@example.com" are two accounts
// for the same inbox; and since every lookup is an exact match, a user who
// registers in one casing and signs in with another gets a 401 that looks
// like a wrong password.
//
// Non-string input is passed through untouched — the routes guard for a
// missing email before calling this, and coercing here would turn junk
// payloads into plausible-looking addresses.
export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : email;
}
