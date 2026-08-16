import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  // Resolves the active_org cookie against the caller's memberships, falling
  // back to their default — a cookie naming someone else's organization
  // lands here as "no membership", not as access.
  const membership = await getActiveMembership(req, user.id);
  if (!membership) {
    res.status(404).json({ error: "No organization" });
    return;
  }

  const { id, name, slug, role, features } = membership;
  res.status(200).json({ id, name, slug, role, features });
}
