import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { normalizeEmail } from "@/lib/email";
import { passwordResetTokenTtlMs } from "@/config/auth";
import {
  TOKEN_PURPOSES,
  issueVerificationToken,
} from "@/lib/verification-tokens";
import { sendPasswordResetEmail } from "@/lib/auth-emails";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { email: rawEmail } = req.body ?? {};
  if (!rawEmail) {
    res.status(422).json({ error: "email is required" });
    return;
  }

  const email = normalizeEmail(rawEmail);

  const [user] = await db.select().from(users).where(eq(users.email, email));

  // Generic 200 like `otp/request` and `confirm/resend`.
  //
  // An unconfirmed account is skipped on purpose: it has its own way back in
  // (`confirm/resend`), and mailing a reset link to an address that was never
  // proven would turn this into a second, quieter path to taking over an
  // account somebody typo'd into the signup form.
  if (user && user.confirmedAt) {
    const token = await issueVerificationToken(db, {
      userId: user.id,
      purpose: TOKEN_PURPOSES.passwordReset,
      ttlMs: passwordResetTokenTtlMs,
    });

    await sendPasswordResetEmail({ to: email, token });
  }

  res.status(200).json({ status: "sent" });
}
