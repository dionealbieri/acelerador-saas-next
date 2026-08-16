import { z } from "zod";

import { billingConfig } from "@/config/billing";

const PLAN_INTERVALS = ["month", "year"];

// Fábrica pelo mesmo motivo de createAuthSchemas: as mensagens de erro
// dependem do tradutor do locale ativo.
//
// Validado no servidor também (não só no cliente via zodResolver), ao
// contrário das rotas de admin/users hoje — desvio deliberado: o formulário
// de plano tem regras cruzadas (interval obrigatório só quando pago) e um
// mapa de limites de formato livre, onde uma checagem manual na rota
// divergiria fácil do schema do cliente.
export function createPlanSchemas(t) {
  const key = z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]+$/, t("admin.plans.validation.key"));

  const name = z.string().trim().min(1, t("auth.validation.required"));

  const priceCents = z
    .number()
    .int()
    .min(0, t("admin.plans.validation.priceCents"));

  const currency = z.string().trim().toLowerCase().length(3);

  // `.nullable()` alone still requires the key to be present as `null` —
  // an admin request that simply omits `interval` for a free plan (the
  // common case) would otherwise fail with "required", not the friendly
  // cross-field message below. `.default(null)` covers the omitted case.
  const interval = z.enum(PLAN_INTERVALS).nullable().default(null);

  const trialDays = z.number().int().min(0);

  const features = z.array(z.string().trim().min(1)).default([]);

  // Absent/omitted key = unlimited (see getLimit()) — a positive integer is
  // the only accepted explicit cap.
  const limits = z.record(z.string(), z.number().int().positive()).default({});

  const base = z.object({
    key,
    name,
    description: z.string().trim().optional().nullable(),
    priceCents,
    currency: currency.default(billingConfig.defaultCurrency),
    interval,
    trialDays: trialDays.default(billingConfig.defaultTrialDays),
    features,
    limits,
    active: z.boolean().default(true),
    isDefault: z.boolean().default(false),
    sortOrder: z.number().int().default(0),
  });

  // Cross-field rule: a paid plan needs an interval, a free one can't have
  // one — enforced once here instead of duplicated in every route.
  const createPlan = base.refine(
    (value) => (value.priceCents > 0 ? value.interval !== null : true),
    {
      path: ["interval"],
      message: t("admin.plans.validation.intervalRequired"),
    }
  );

  const updatePlan = base.partial().extend({ key: key.optional() });

  return {
    key,
    name,
    priceCents,
    currency,
    interval,
    features,
    limits,
    createPlan,
    updatePlan,
  };
}
