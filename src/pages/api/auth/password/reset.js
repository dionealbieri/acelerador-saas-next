import { sql, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users, verificationTokens } from "@/db/schema";
import { hashPassword } from "@/lib/password";
import {
  TOKEN_PURPOSES,
  findVerificationToken,
} from "@/lib/verification-tokens";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { token, password } = req.body ?? {};
  if (!token || !password) {
    res.status(422).json({ error: "token and password are required" });
    return;
  }

  const { status, record } = await findVerificationToken({
    token,
    purpose: TOKEN_PURPOSES.passwordReset,
  });

  // Same codes `confirm` already uses: 400 for a token that is unknown, used
  // or of another purpose; 410 for one that only ran out of time — the second
  // is worth asking for another link, the first isn't.
  if (status === "invalid") {
    res.status(400).json({ error: "Invalid or already used token" });
    return;
  }
  if (status === "expired") {
    res.status(410).json({ error: "Token expired" });
    return;
  }

  const passwordHash = await hashPassword(password);

  // The epoch bump is what makes the reset mean something: without it the
  // cookie whoever took the account is already holding stays valid for the
  // rest of the 7-day TTL, and the reset is theatre.
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash,
        sessionEpoch: sql`${users.sessionEpoch} + 1`,
      })
      .where(eq(users.id, record.userId));

    await tx
      .update(verificationTokens)
      .set({ consumedAt: new Date() })
      .where(eq(verificationTokens.id, record.id));
  });

  res.status(200).json({ status: "reset" });
}
