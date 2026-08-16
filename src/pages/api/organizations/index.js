import { requireUser } from "@/lib/auth-guard";
import { listMembershipsForUser } from "@/lib/organization-guard";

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

  // Scoped to the caller's memberships by construction — there is no
  // "list all organizations" query anywhere in the template.
  const memberships = await listMembershipsForUser(user.id);

  res.status(200).json({
    organizations: memberships.map(({ id, name, slug, role }) => ({
      id,
      name,
      slug,
      role,
    })),
  });
}
