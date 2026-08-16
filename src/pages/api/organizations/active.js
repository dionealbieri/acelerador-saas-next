import { requireUser } from "@/lib/auth-guard";
import {
  activeOrganizationCookie,
  getMembership,
} from "@/lib/organization-guard";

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

  const { organizationId } = req.body ?? {};
  if (!organizationId) {
    res.status(422).json({ error: "organizationId is required" });
    return;
  }

  const membership = await getMembership({
    userId: user.id,
    organizationId,
  });

  // 404 rather than 403: a non-member shouldn't be able to tell an
  // organization that exists from one that doesn't.
  if (!membership) {
    res.status(404).json({ error: "Organization not found" });
    return;
  }

  const { id, name, slug, role, features } = membership;
  res.setHeader("Set-Cookie", activeOrganizationCookie(id));
  res.status(200).json({ id, name, slug, role, features });
}
