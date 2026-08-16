import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users } from "./schema.js";
import { hashPassword } from "../lib/password.js";
import { normalizeEmail } from "../lib/email.js";

// Bootstraps the platform admin — the only way `platformRole: "admin"` can
// come to exist, since nobody can self-promote through the app (see
// ROADMAP.md "Admin / backoffice de plataforma"). Safe to re-run: an
// existing account is promoted in place rather than duplicated, which also
// makes this the way to regain admin access if the flag is ever lost.
//
// Runs its own short-lived connection instead of importing `db/client.js`:
// that module caches its connection on `globalThis` for Next's dev-server
// hot reload, which would leave this one-off script's process hanging open
// after the work is done.

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const rawEmail = process.env.ADMIN_EMAIL;
if (!rawEmail) {
  throw new Error("ADMIN_EMAIL is not set — see .env.example");
}
const email = normalizeEmail(rawEmail);

// Optional — this account has no signup form to collect a name from, and
// "Admin" is a fine placeholder for someone who can rename themselves in
// /settings the moment they log in.
const name = process.env.ADMIN_NAME?.trim() || "Admin";

const providedPassword = process.env.ADMIN_PASSWORD?.trim() || null;
// Generated lazily, only in the branch that actually stores it — printing a
// password the script never applied would be actively misleading.
let generatedPassword = null;

const sql = postgres(connectionString, { max: 1 });
const db = drizzle(sql);

try {
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email));

  if (!existing) {
    if (!providedPassword) {
      generatedPassword = randomBytes(18).toString("base64url");
    }
    await db.insert(users).values({
      name,
      email,
      passwordHash: await hashPassword(providedPassword ?? generatedPassword),
      confirmedAt: new Date(),
      platformRole: "admin",
    });
    console.log(`Created admin account for ${email}.`);
  } else {
    const patch = {};
    if (existing.platformRole !== "admin") patch.platformRole = "admin";
    if (!existing.confirmedAt) patch.confirmedAt = new Date();
    // Only touch the password when the operator explicitly asked to —
    // re-running the seed without ADMIN_PASSWORD must never lock someone
    // out of a password they already set for themselves.
    if (providedPassword) {
      patch.passwordHash = await hashPassword(providedPassword);
    }

    if (Object.keys(patch).length > 0) {
      await db.update(users).set(patch).where(eq(users.id, existing.id));
      console.log(`Promoted existing account ${email} to admin.`);
    } else {
      console.log(`${email} is already an admin. Nothing to do.`);
    }
  }

  if (generatedPassword) {
    console.log(`Generated password (shown once): ${generatedPassword}`);
  }
} finally {
  await sql.end();
}
