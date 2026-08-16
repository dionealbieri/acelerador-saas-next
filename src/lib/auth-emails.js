import { sendEmail } from "@/lib/mail";
import { getTranslator } from "@/lib/i18n";
import { authConfig } from "@/config/auth";

// One place per email of the auth flow, so the address the link points at and
// the deadline the copy promises are written once. Signup and the resend both
// send the confirmation email; writing the URL twice is how the two drift.
export async function sendConfirmationEmail({ to, token }) {
  const t = getTranslator();

  await sendEmail({
    to,
    subject: t("emails.confirmAccount.subject"),
    text: t("emails.confirmAccount.body", {
      url: `${process.env.APP_URL}/confirm?token=${token}`,
      hours: authConfig.confirmationTokenTtlHours,
    }),
  });
}

export async function sendPasswordResetEmail({ to, token }) {
  const t = getTranslator();

  await sendEmail({
    to,
    subject: t("emails.resetPassword.subject"),
    text: t("emails.resetPassword.body", {
      url: `${process.env.APP_URL}/reset-password?token=${token}`,
      minutes: authConfig.passwordResetTokenTtlMinutes,
    }),
  });
}

// Sent when the platform admin creates an account by hand (ROADMAP.md
// "Admin / backoffice de plataforma") — the account has no password yet,
// this link is how it gets one.
export async function sendAccountSetupEmail({ to, token }) {
  const t = getTranslator();

  await sendEmail({
    to,
    subject: t("emails.accountSetup.subject"),
    text: t("emails.accountSetup.body", {
      url: `${process.env.APP_URL}/account-setup?token=${token}`,
      hours: authConfig.accountSetupTokenTtlHours,
    }),
  });
}
