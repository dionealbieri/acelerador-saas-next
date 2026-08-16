import nodemailer from "nodemailer";

import { siteConfig } from "@/config/site";

// `next dev` hot-reloads modules on every file change — cache on globalThis
// so we don't open a fresh SMTP connection pool per reload (same reasoning
// as the db client in src/db/client.js).
const globalForMail = globalThis;

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
}

const transporter = globalForMail.__mailTransporter ?? createTransporter();

if (process.env.NODE_ENV !== "production") {
  globalForMail.__mailTransporter = transporter;
}

// Central send helper (ROADMAP.md "Infra de Email") — text/plain by
// default, html opt-in per call. Nothing else in the app should call
// nodemailer directly.
export async function sendEmail({ to, subject, text, html }) {
  await transporter.sendMail({
    // Endereço vem do ambiente (`SMTP_FROM`, precisa ser um endereço nu);
    // o nome que aparece na caixa de entrada vem do config do produto.
    from: {
      name: siteConfig.contact.emailFromName,
      address: process.env.SMTP_FROM,
    },
    to,
    subject,
    text,
    ...(html ? { html } : {}),
  });
}
