import { requireStaff } from "@/lib/auth-guard";
import { isUuid } from "@/lib/organizations";
import { updatePlan } from "@/lib/plans";
import { createPlanSchemas } from "@/lib/schemas/plans";
import { getTranslator } from "@/lib/i18n";

export default async function handler(req, res) {
  if (req.method !== "PATCH") {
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
    res.status(404).json({ error: "Plan not found" });
    return;
  }

  const t = getTranslator();
  const result = createPlanSchemas(t).updatePlan.safeParse(req.body ?? {});
  if (!result.success) {
    res.status(422).json({ error: result.error.issues[0]?.message });
    return;
  }

  const plan = await updatePlan(id, result.data);
  if (!plan) {
    res.status(404).json({ error: "Plan not found" });
    return;
  }

  res.status(200).json({ plan });
}
