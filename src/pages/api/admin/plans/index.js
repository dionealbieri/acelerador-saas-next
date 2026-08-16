import { requireStaff } from "@/lib/auth-guard";
import { listPlans, createPlan, getPlanByKey } from "@/lib/plans";
import { createPlanSchemas } from "@/lib/schemas/plans";
import { getTranslator } from "@/lib/i18n";

export default async function handler(req, res) {
  // 404, not 401/403, for every method — see requireStaff.
  const staff = await requireStaff(req);
  if (!staff) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  if (req.method === "GET") {
    const items = await listPlans();
    res.status(200).json({ items });
    return;
  }

  if (req.method === "POST") {
    const t = getTranslator();
    const result = createPlanSchemas(t).createPlan.safeParse(req.body ?? {});
    if (!result.success) {
      res.status(422).json({ error: result.error.issues[0]?.message });
      return;
    }

    const existing = await getPlanByKey(result.data.key);
    if (existing) {
      res.status(409).json({ error: "A plan with this key already exists" });
      return;
    }

    const plan = await createPlan(result.data);
    res.status(201).json({ plan });
    return;
  }

  res.status(405).json({ error: "Method not allowed" });
}
