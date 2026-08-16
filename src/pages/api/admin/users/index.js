import { requireStaff } from "@/lib/auth-guard";
import { listUsers, createAccountForCustomer } from "@/lib/admin-users";

export default async function handler(req, res) {
  // 404, not 401/403, for every method — see requireStaff.
  const staff = await requireStaff(req);
  if (!staff) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  if (req.method === "GET") {
    const { q } = req.query;
    const page = Number(req.query.page) || 1;

    const result = await listUsers({ q, page });
    res.status(200).json(result);
    return;
  }

  if (req.method === "POST") {
    const { name: rawName, email } = req.body ?? {};
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || !email) {
      res.status(422).json({ error: "name and email are required" });
      return;
    }

    const result = await createAccountForCustomer({ name, email });
    if (result.status === "duplicate") {
      res.status(409).json({ error: "Email already registered" });
      return;
    }

    res.status(201).json({
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
    });
    return;
  }

  res.status(405).json({ error: "Method not allowed" });
}
