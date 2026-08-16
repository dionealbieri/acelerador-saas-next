import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { TOKEN_PURPOSES, verifyOtpToken } from "@/lib/verification-tokens";
import { createSessionCookie } from "@/lib/session";
import { normalizeEmail } from "@/lib/email";
import { authConfig } from "@/config/auth";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { email: rawEmail, code } = req.body ?? {};
  if (!rawEmail || !code) {
    res.status(422).json({ error: "email and code are required" });
    return;
  }

  const email = normalizeEmail(rawEmail);

  const [user] = await db.select().from(users).where(eq(users.email, email));
  // Same generic failure as an unknown account for a disabled one too — a
  // code minted before the disable would otherwise still open a fresh
  // session, and this endpoint already refuses to say which failure mode
  // it hit.
  if (!user || user.disabledAt) {
    res.status(401).json({ error: "Invalid or expired code" });
    return;
  }

  // Uma resposta só para todos os modos de falha — código errado, vencido ou
  // esgotado. Distinguir "esgotado" contaria ao atacante que a conta existe,
  // que é justamente o que o `otp/request` se recusa a contar ao responder
  // 200 sempre.
  const result = await verifyOtpToken({
    userId: user.id,
    purpose: TOKEN_PURPOSES.otpLogin,
    code,
    maxAttempts: authConfig.otpMaxAttempts,
  });

  if (result.status !== "valid") {
    res.status(401).json({ error: "Invalid or expired code" });
    return;
  }

  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, user.id));

  res.setHeader("Set-Cookie", createSessionCookie(user));
  res.status(200).json({ id: user.id, email: user.email });
}
