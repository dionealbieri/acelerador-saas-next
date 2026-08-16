import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users, verificationTokens } from "@/db/schema";
import {
  TOKEN_PURPOSES,
  findVerificationToken,
} from "@/lib/verification-tokens";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { token } = req.query;
  if (!token) {
    res.status(400).json({ error: "token is required" });
    return;
  }

  const { status, record } = await findVerificationToken({
    token,
    purpose: TOKEN_PURPOSES.emailConfirmation,
  });

  if (status === "invalid") {
    res.status(400).json({ error: "Invalid or already used token" });
    return;
  }

  if (status === "expired") {
    res.status(410).json({ error: "Token expired" });
    return;
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ confirmedAt: new Date() })
      .where(eq(users.id, record.userId));
    await tx
      .update(verificationTokens)
      .set({ consumedAt: new Date() })
      .where(eq(verificationTokens.id, record.id));
  });

  res.status(200).json({ status: "confirmed" });
}
