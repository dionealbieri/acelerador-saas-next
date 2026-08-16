// Seeds the two default plans (ROADMAP.md "Fase 5.5 — Billing"): a Free plan
// with an example limit, and an unlimited Premium plan. Kept separate from
// `npm run db:seed` (the admin-bootstrap script) on purpose: seeding a paid
// plan makes a real network call to Stripe and requires STRIPE_SECRET_KEY,
// a materially different precondition than the purely-local admin bootstrap
// — mixing them would make `db:seed` fail (or silently skip a step) for a
// buyer who hasn't set up Stripe yet.
//
// Idempotent by `plans.key`. Deliberately does NOT import src/lib/plans.js's
// createPlan() (which the admin route uses) — that module, like most of
// src/lib, imports other files via the `@/` path alias (jsconfig.json),
// which only Next's bundler/TypeScript tooling resolves. This script runs
// under plain `node --env-file=.env`, which has no idea what `@/` means and
// crashes with ERR_MODULE_NOT_FOUND. Same reason src/db/seed.js never
// touches `@/`-aliased code either — every import here is relative or a
// bare package specifier. The Stripe-sync rule (priceCents === 0 skips
// Stripe, > 0 creates a real Product+Price) is duplicated below; keep it in
// sync with createPlan() in src/lib/plans.js if that rule ever changes.
//
// Imports src/db/client.js directly (same choice e2e/helpers/db.js makes)
// instead of rolling its own connection — that module's globalThis caching
// (for Next's dev-server hot reload) is harmless for a one-off script, and
// the explicit db.$client.end() below closes it before the process exits.

import { eq } from "drizzle-orm";
import { db } from "./client.js";
import { plans } from "./schema.js";
import { createStripeProductAndPrice } from "../lib/stripe-client.js";

async function createPlan({
  key,
  name,
  description,
  priceCents,
  currency,
  interval,
  trialDays,
  features,
  limits,
  active,
  isDefault,
  sortOrder,
}) {
  let stripeProductId = null;
  let stripePriceId = null;

  if (priceCents > 0) {
    const created = await createStripeProductAndPrice({
      key,
      name,
      description,
      priceCents,
      currency,
      interval,
    });
    stripeProductId = created.productId;
    stripePriceId = created.priceId;
  }

  if (isDefault) {
    await db
      .update(plans)
      .set({ isDefault: false })
      .where(eq(plans.isDefault, true));
  }

  const [plan] = await db
    .insert(plans)
    .values({
      key,
      name,
      description,
      priceCents,
      currency,
      interval: priceCents > 0 ? interval : null,
      trialDays,
      stripeProductId,
      stripePriceId,
      features,
      limits,
      active,
      isDefault,
      sortOrder,
    })
    .returning();
  return plan;
}

async function getPlanByKey(key) {
  const [plan] = await db.select().from(plans).where(eq(plans.key, key));
  return plan ?? null;
}

const DEFAULT_PLANS = [
  {
    key: "free",
    name: "Free",
    description: "Plano gratuito, com limites.",
    priceCents: 0,
    currency: "brl",
    interval: null,
    trialDays: 0,
    features: [],
    // Example limit — a buyer replaces "exampleItems" with their own
    // resource key(s) (see src/pages/api/example/limited.js). An
    // intermediate tier is just another row here with a looser limit and a
    // price between Free and Premium — not shipped by default.
    limits: { exampleItems: 3 },
    active: true,
    isDefault: true,
    sortOrder: 0,
  },
  {
    key: "premium",
    name: "Premium",
    description: "Plano ilimitado.",
    priceCents: 9900,
    currency: "brl",
    interval: "month",
    trialDays: 0,
    features: [],
    // Empty object = nothing capped = unlimited for every key.
    limits: {},
    active: true,
    isDefault: false,
    sortOrder: 1,
  },
];

try {
  for (const definition of DEFAULT_PLANS) {
    const existing = await getPlanByKey(definition.key);

    if (existing) {
      console.log(`Plan "${definition.key}" already exists. Skipping.`);
      continue;
    }

    await createPlan(definition);
    console.log(`Created plan "${definition.key}".`);
  }
} finally {
  await db.$client.end();
}
