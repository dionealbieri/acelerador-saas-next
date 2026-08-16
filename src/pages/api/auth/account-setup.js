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
    purpose: TOKEN_PURPOSES.accountSetup,
  });

  // Same codes `password/reset` already uses: 400 for a token that is
  // unknown, used or of another purpose; 410 for one that only ran out of
  // time.
  if (status === "invalid") {
    res.status(400).json({ error: "Invalid or already used token" });
    return;
  }
  if (status === "expired") {
    res.status(410).json({ error: "Token expired" });
    return;
  }

  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash,
        // Consuming this link is the proof of ownership that a normal
        // signup gets from the confirmation email — this account never got
        // one (see ROADMAP.md "Admin / backoffice de plataforma").
        confirmedAt: new Date(),
        sessionEpoch: sql`${users.sessionEpoch} + 1`,
      })
      .where(eq(users.id, record.userId));

    await tx
      .update(verificationTokens)
      .set({ consumedAt: new Date() })
      .where(eq(verificationTokens.id, record.id));
  });

  res.status(200).json({ status: "activated" });
}
