import { db } from "@/db/client";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/password";
import {
  TOKEN_PURPOSES,
  issueVerificationToken,
} from "@/lib/verification-tokens";
import { sendConfirmationEmail } from "@/lib/auth-emails";
import { normalizeEmail } from "@/lib/email";
import { confirmationTokenTtlMs } from "@/config/auth";
import { getTranslator } from "@/lib/i18n";
import {
  createOrganizationWithOwner,
  defaultOrganizationName,
} from "@/lib/organizations";

const UNIQUE_VIOLATION = "23505";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { name: rawName, email: rawEmail, password } = req.body ?? {};
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || !rawEmail || !password) {
    res.status(422).json({ error: "name, email and password are required" });
    return;
  }

  // Canonical from here down — the stored address, the uniqueness check and
  // the recipient of the confirmation email all have to agree.
  const email = normalizeEmail(rawEmail);

  const passwordHash = await hashPassword(password);
  const t = getTranslator();

  let user;
  try {
    // The account and its organization are created together or not at all
    // (ROADMAP.md "Multi-tenancy"): every user owns one from here on, and a
    // signup rejected as duplicate leaves no ownerless organization behind.
    user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ name, email, passwordHash })
        .returning();

      await createOrganizationWithOwner(tx, {
        name: defaultOrganizationName(email, t),
        userId: created.id,
      });

      return created;
    });
  } catch (error) {
    // drizzle-orm wraps the driver error in `.cause` rather than exposing
    // `.code` on the error it throws.
    if (error.cause?.code === UNIQUE_VIOLATION) {
      res.status(409).json({ error: "Email already registered" });
      return;
    }
    throw error;
  }

  const token = await issueVerificationToken(db, {
    userId: user.id,
    purpose: TOKEN_PURPOSES.emailConfirmation,
    ttlMs: confirmationTokenTtlMs,
  });

  await sendConfirmationEmail({ to: email, token });

  res.status(201).json({ id: user.id, name: user.name, email: user.email });
}
