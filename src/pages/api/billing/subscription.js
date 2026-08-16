import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { canManageMembers } from "@/lib/organizations";
import { getSubscriptionForOrganization } from "@/lib/billing";
import { listPlans } from "@/lib/plans";

// Open to any member of the active organization — only *changing* the plan
// or billing details (checkout.js, portal.js) requires canManageMembers.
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
  if (!membership) {
    res.status(404).json({ error: "No organization" });
    return;
  }

  const result = await getSubscriptionForOrganization(membership.id);
  const allPlans = await listPlans();

  res.status(200).json({
    plan: result?.plan ?? null,
    subscription: result?.subscription ?? null,
    role: membership.role,
    canManageBilling: canManageMembers(membership),
    availablePlans: allPlans
      .filter((plan) => plan.active)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  });
}
