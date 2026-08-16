import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { withinLimit } from "@/lib/limits";

// Reference route demonstrating withinLimit(membership, key, currentCount)
// gating a real HTTP route (ROADMAP.md "Fase 5.5 — Billing") — not a real
// feature. Safe to delete once a real limit-gated route exists.
//
// "exampleItems" is a placeholder resource key — the count of whatever it
// represents would normally come from a query against the buyer's own
// table (e.g. `count(*) from projects where organization_id = ...`); this
// route takes it as a query param instead, since the template has no real
// countable resource of its own. Copy this shape (requireUser ->
// getActiveMembership -> withinLimit) for an actual quota check.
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
  const currentCount = Number(req.query.currentCount) || 0;

  if (!withinLimit(membership, "exampleItems", currentCount)) {
    res.status(403).json({ error: "Limit reached for: exampleItems" });
    return;
  }

  res.status(200).json({ status: "ok" });
}
