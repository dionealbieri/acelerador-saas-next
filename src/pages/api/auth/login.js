import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { verifyPassword } from "@/lib/password";
import { createSessionCookie } from "@/lib/session";
import { normalizeEmail } from "@/lib/email";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { email: rawEmail, password } = req.body ?? {};
  if (!rawEmail || !password) {
    res.status(422).json({ error: "email and password are required" });
    return;
  }

  // Stored addresses are canonical, so the lookup has to be too — otherwise
  // signing in with a different casing than the one used at signup misses
  // the row and reads as a wrong password.
  const email = normalizeEmail(rawEmail);

  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  if (!user.confirmedAt) {
    res.status(403).json({ error: "Account not confirmed" });
    return;
  }

  // Distinct from the check above so the login form can tell the two apart
  // (see login.js) — the password was already proven correct at this point,
  // so naming the reason doesn't leak anything the caller didn't just show
  // they already knew.
  if (user.disabledAt) {
    res.status(403).json({ error: "Account disabled" });
    return;
  }

  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, user.id));

  res.setHeader("Set-Cookie", createSessionCookie(user));
  res.status(200).json({ id: user.id, email: user.email });
}
