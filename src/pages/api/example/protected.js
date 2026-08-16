import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { can } from "@/lib/can";

// Reference route demonstrating can(membership, "action:resource") gating a
// real HTTP route (ROADMAP.md "Autorização") — not a real feature. Safe to
// delete once an actual feature-gated route exists (Fase 5).
//
// Since Fase 4 the features being checked belong to the membership in the
// *active* organization, not to the user: the same account can be on a paid
// plan in one organization and a free one in another.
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

  const membership = await getActiveMembership(req, user.id);
  if (!can(membership, "read:example")) {
    res.status(403).json({ error: "Missing required feature: read:example" });
    return;
  }

  res.status(200).json({ status: "ok" });
}
