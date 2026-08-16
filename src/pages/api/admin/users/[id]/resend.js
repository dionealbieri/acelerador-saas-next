import { requireStaff } from "@/lib/auth-guard";
import { isUuid } from "@/lib/organizations";
import { resendAccess } from "@/lib/admin-users";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const staff = await requireStaff(req);
  if (!staff) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const { id } = req.query;
  if (!isUuid(id)) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const result = await resendAccess(id);
  if (result.status === "not_found") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.status(200).json({ status: result.status });
}
