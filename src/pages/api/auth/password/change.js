import { sql, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/password";
import { requireUser } from "@/lib/auth-guard";
import { createSessionCookie } from "@/lib/session";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const { currentPassword, password } = req.body ?? {};
  if (!currentPassword || !password) {
    res
      .status(422)
      .json({ error: "currentPassword and password are required" });
    return;
  }

  // 403, not 401: the request is authenticated — a valid session cookie got
  // it here. What's missing is proof that whoever holds the cookie also knows
  // the password, which is exactly what stops a stolen session from becoming
  // a stolen account.
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    res.status(403).json({ error: "Current password does not match" });
    return;
  }

  const passwordHash = await hashPassword(password);

  const [updated] = await db
    .update(users)
    .set({ passwordHash, sessionEpoch: sql`${users.sessionEpoch} + 1` })
    .where(eq(users.id, user.id))
    .returning();

  // Every session is revoked, including the one that made this request — so
  // it gets a new cookie in the response. Logging someone out of the tab they
  // just changed their password in would be the wrong reading of "end my
  // other sessions".
  res.setHeader("Set-Cookie", createSessionCookie(updated));
  res.status(200).json({ status: "changed" });
}
