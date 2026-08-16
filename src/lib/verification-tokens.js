import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { verificationTokens } from "@/db/schema";
import { generateToken, hashToken } from "@/lib/tokens";

// The `purpose` column is part of every lookup, never an afterthought: it is
// what keeps a confirmation link from working on the password-reset route.
// Spelled out here so a typo in one route can't silently mint a token nobody
// will ever be able to redeem.
export const TOKEN_PURPOSES = {
  emailConfirmation: "email_confirmation",
  passwordReset: "password_reset",
  otpLogin: "otp_login",
  // Consumido em /account-setup: define a senha de uma conta criada pelo
  // admin e carimba `confirmed_at` junto (ver src/lib/admin-users.js). Não
  // reaproveita `passwordReset` de propósito — a conta nunca teve senha para
  // "redefinir", e manter o `purpose` próprio deixa reenvio e expiração
  // evoluir sem arrastar o fluxo de "esqueci minha senha" junto.
  accountSetup: "account_setup",
};

// Issues a single-use token and returns the raw value — only the hash is
// stored, same reasoning as password hashing.
//
// Any token still pending for the same user and purpose is consumed first, so
// there is exactly one live link per account per flow. Same rule the
// organization re-invite already follows: a resend replaces, it doesn't
// stack, and a link that leaked stops working the moment a new one is asked
// for.
//
// Takes the client explicitly (`db` or a transaction handle) because signup
// mints its token inside the transaction that creates the account.
//
// `token` is only passed by the OTP flow, which needs a value the user can
// type rather than 32 random bytes. Minting it here anyway — instead of
// letting that route insert its own row — is what guarantees a single live
// code per account, which `verifyOtpToken` below depends on to know which
// row a wrong guess belongs to.
export async function issueVerificationToken(
  client,
  { userId, purpose, ttlMs, token = generateToken() }
) {
  await client
    .update(verificationTokens)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.consumedAt)
      )
    );

  await client.insert(verificationTokens).values({
    userId,
    tokenHash: hashToken(token),
    purpose,
    expiresAt: new Date(Date.now() + ttlMs),
  });

  return token;
}

// Resolves a raw token to its row, telling the three failure modes apart so
// the caller can map them to the status codes the API already uses elsewhere:
// 400 for a token that is unknown/used/of another purpose, 410 for one that
// merely ran out of time — the second is worth retrying, the first isn't.
export async function findVerificationToken({ token, purpose }) {
  const [record] = await db
    .select()
    .from(verificationTokens)
    .where(
      and(
        eq(verificationTokens.tokenHash, hashToken(token)),
        eq(verificationTokens.purpose, purpose)
      )
    );

  if (!record || record.consumedAt) return { status: "invalid" };
  if (record.expiresAt < new Date()) return { status: "expired" };

  return { status: "valid", record };
}

// Whether this user ever had a token of this purpose, consumed or not —
// used by the admin "resend" action (src/lib/admin-users.js) to tell an
// account the admin created (has an `accountSetup` row somewhere in its
// history) from one that self-signed-up, without a column dedicated to
// recording that origin.
export async function hasVerificationToken({ userId, purpose }) {
  const [row] = await db
    .select({ id: verificationTokens.id })
    .from(verificationTokens)
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, purpose)
      )
    )
    .limit(1);

  return Boolean(row);
}

// The OTP counterpart of `findVerificationToken`, and deliberately a different
// shape: a code short enough to be typed is short enough to be guessed, so the
// row can't be found by its hash. A wrong guess would match nothing, and a
// lookup that finds nothing has nowhere to record the attempt — which is why
// counting has to be built into the lookup rather than bolted onto the route.
//
// So the pending code is resolved by its owner, compared in memory, and the
// miss written back. On the Nth miss the row is consumed: the guessing stops,
// and the real user's way out is asking for a new code (the request route
// replaces this row anyway).
//
// The caller gets a single "invalid" for every failure mode — unknown code,
// expired, exhausted. Telling them apart would answer a question the request
// route already refuses to answer (200 whether or not the account exists),
// since only a real, confirmed account can have a code to exhaust.
export async function verifyOtpToken({ userId, purpose, code, maxAttempts }) {
  const [record] = await db
    .select()
    .from(verificationTokens)
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.consumedAt)
      )
    )
    .orderBy(desc(verificationTokens.createdAt))
    .limit(1);

  if (!record) return { status: "invalid" };
  if (record.expiresAt < new Date()) return { status: "invalid" };

  if (record.tokenHash !== hashToken(code)) {
    // The increment is computed by the database, not by us, so two guesses
    // racing each other still count as two. The burn threshold does read the
    // value we loaded, so a race can let a guess or two past the limit —
    // harmless at this scale, and the per-IP rate limit (see the "Rate
    // limiting" entry in ENHANCEMENTS.md) is what closes the volume side of
    // this attack anyway.
    const exhausted = record.attempts + 1 >= maxAttempts;
    await db
      .update(verificationTokens)
      .set({
        attempts: sql`${verificationTokens.attempts} + 1`,
        ...(exhausted ? { consumedAt: new Date() } : {}),
      })
      .where(eq(verificationTokens.id, record.id));

    return { status: "invalid" };
  }

  await db
    .update(verificationTokens)
    .set({ consumedAt: new Date() })
    .where(eq(verificationTokens.id, record.id));

  return { status: "valid", record };
}
