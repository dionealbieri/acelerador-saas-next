import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import {
  TOKEN_PURPOSES,
  issueVerificationToken,
} from "@/lib/verification-tokens";
import { sendEmail } from "@/lib/mail";
import { normalizeEmail } from "@/lib/email";
import { authConfig, otpTtlMs } from "@/config/auth";
import { getTranslator } from "@/lib/i18n";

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

  // Also the address the code is mailed to below — a lookup miss here is
  // silent by design (see the 200 below), so a casing mismatch would leave
  // the user waiting for a code that was never sent.
  const email = normalizeEmail(rawEmail);

  const [user] = await db.select().from(users).where(eq(users.email, email));

  // Always 200 regardless of whether the account exists/is confirmed/is
  // disabled — avoids leaking which emails are registered.
  if (user && user.confirmedAt && !user.disabledAt) {
    // `randomInt` tem limite superior exclusivo, então 10^N cobre todos os
    // códigos de N dígitos; o padStart preserva os que começam com zero.
    const code = String(randomInt(0, 10 ** authConfig.otpLength)).padStart(
      authConfig.otpLength,
      "0"
    );
    // Emitido pelo helper, e não com um insert local, para o pedido novo
    // consumir o código pendente: um código vivo por conta. É o que permite
    // ao `verify` achar a linha pelo dono e contar a tentativa errada — e de
    // quebra dá ao usuário que errou N vezes uma saída (pedir outro código).
    await issueVerificationToken(db, {
      userId: user.id,
      purpose: TOKEN_PURPOSES.otpLogin,
      ttlMs: otpTtlMs,
      token: code,
    });

    const t = getTranslator();
    await sendEmail({
      to: email,
      subject: t("emails.otpLogin.subject"),
      text: t("emails.otpLogin.body", {
        code,
        minutes: authConfig.otpTtlMinutes,
      }),
    });
  }

  res.status(200).json({ status: "sent" });
}
