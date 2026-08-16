import { requireStaff } from "@/lib/auth-guard";
import { isUuid } from "@/lib/organizations";
import { disableUser } from "@/lib/admin-users";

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

  // Disabling bumps `session_epoch`, which would end this very request's
  // own session — and leave nobody with access left to undo it.
  if (id === staff.id) {
    res.status(409).json({ error: "Cannot disable your own account" });
    return;
  }

  const user = await disableUser(id);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.status(200).json({ id: user.id, disabledAt: user.disabledAt });
}
