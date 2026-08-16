import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { readSessionFromRequest } from "@/lib/session";
import { isStaff } from "@/lib/platform";

// Shared by every protected page's getServerSideProps *and* every
// authenticated API route — reads the session cookie and confirms the user
// still exists and hasn't revoked the cookie since it was issued, so a caller
// can redirect to /login (or answer 401) in one call.
//
// The epoch comparison is the reason no route may resolve a session on its
// own: signature and expiry are checked without the database, but "this
// cookie predates the password reset" can only be answered by the user row,
// which this function was already loading.
export async function requireUser(req) {
  const session = readSessionFromRequest(req);
  if (!session) return null;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.userId));

  if (!user || user.sessionEpoch !== session.epoch || user.disabledAt) {
    return null;
  }

  return user;
}

// Counterpart of `requireUser` for the `/admin` area. Collapses "no
// session" and "session, but not staff" into the same `null` on purpose:
// every caller treats a miss as 404, never 401 or a login redirect,
// because the point of platform staff is that its existence isn't
// confirmed to anyone else either (see ROADMAP.md "Admin / backoffice de
// plataforma").
export async function requireStaff(req) {
  const user = await requireUser(req);
  return user && isStaff(user) ? user : null;
}
