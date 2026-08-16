import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = "session";

function sign(payload) {
  return createHmac("sha256", process.env.AUTH_SECRET)
    .update(payload)
    .digest("hex");
}

// Stateless signed cookie (no `sessions` table) — see ROADMAP.md /
// the Fase 3 plan for why. Format: `userId.epoch.expiresAt.signature`.
//
// The epoch is what a stateless cookie was missing: signature and expiry only
// prove the cookie was issued by us and is still young, never that it should
// *still* be honoured. Carrying `users.session_epoch` inside the payload lets
// a password reset invalidate every cookie already handed out, at the cost of
// one comparison in `requireUser` — which already loads the user row.
export function createSessionCookie(user) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `${user.id}.${user.sessionEpoch}.${expiresAt}`;
  const token = `${payload}.${sign(payload)}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${COOKIE_NAME}=${token}; HttpOnly; Path=/; Max-Age=${
    SESSION_TTL_MS / 1000
  }; SameSite=Lax${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

// Everything this can decide without touching the database: the cookie is
// ours, it hasn't expired, and this is who it claims to be. Whether the claim
// still holds is `requireUser`'s call — nothing outside `src/lib/auth-guard.js`
// should be reading this directly, or the epoch check gets skipped.
export function readSessionFromRequest(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 4) return null;

  const [userId, epochRaw, expiresAtRaw, signature] = parts;
  const expected = sign(`${userId}.${epochRaw}.${expiresAtRaw}`);

  const signatureBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (
    signatureBuf.length !== expectedBuf.length ||
    !timingSafeEqual(signatureBuf, expectedBuf)
  ) {
    return null;
  }

  if (Date.now() > Number(expiresAtRaw)) return null;

  return { userId, epoch: Number(epochRaw) };
}
