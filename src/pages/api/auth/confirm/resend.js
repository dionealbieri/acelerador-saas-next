import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { normalizeEmail } from "@/lib/email";
import { confirmationTokenTtlMs } from "@/config/auth";
import {
  TOKEN_PURPOSES,
  issueVerificationToken,
} from "@/lib/verification-tokens";
import { sendConfirmationEmail } from "@/lib/auth-emails";

// The way out of the dead end (ROADMAP.md, Fase 4.5): with the confirmation
// token expired there is no other door — `login` answers 403, `otp/request`
// ignores unconfirmed accounts and a second signup collides with the unique
// on `users.email`.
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

  // Always 200, same contract as `otp/request`: the answer must not tell an
  // anonymous caller which addresses are registered, or whether one of them
  // is still pending confirmation.
  if (user && !user.confirmedAt) {
    const token = await issueVerificationToken(db, {
      userId: user.id,
      purpose: TOKEN_PURPOSES.emailConfirmation,
      ttlMs: confirmationTokenTtlMs,
    });

    await sendConfirmationEmail({ to: email, token });
  }

  res.status(200).json({ status: "sent" });
}
