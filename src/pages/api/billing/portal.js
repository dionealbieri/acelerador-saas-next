import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { canManageMembers } from "@/lib/organizations";
import { startPortalSession } from "@/lib/billing";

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

  const membership = await getActiveMembership(req, user.id);
  if (!membership) {
    res.status(404).json({ error: "No organization" });
    return;
  }

  if (!canManageMembers(membership)) {
    res.status(403).json({ error: "Only owners/admins can manage billing" });
    return;
  }

  const result = await startPortalSession({
    organizationId: membership.id,
    returnUrl: `${process.env.APP_URL}/billing`,
  });

  if (result.error === "no_billing_account") {
    res.status(409).json({ error: "no_billing_account" });
    return;
  }

  res.status(200).json({ url: result.url });
}
