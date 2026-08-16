import { asc, eq, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { plans } from "@/db/schema";
import {
  createStripeProductAndPrice,
  createNewPriceForPlan,
  archiveStripePrice,
  archiveStripeProduct,
  updateStripeProduct,
} from "@/lib/stripe-client";

export async function listPlans() {
  return db.select().from(plans).orderBy(asc(plans.sortOrder));
}

export async function getPlanById(id) {
  const [plan] = await db.select().from(plans).where(eq(plans.id, id));
  return plan ?? null;
}

export async function getPlanByKey(key) {
  const [plan] = await db.select().from(plans).where(eq(plans.key, key));
  return plan ?? null;
}

// Resolves the plan that maps back to a real Stripe Price id — how the
// webhook handler (src/lib/billing.js) turns a `customer.subscription.*`
// event's price into our own `planId`.
export async function getPlanByStripePriceId(stripePriceId) {
  const [plan] = await db
    .select()
    .from(plans)
    .where(eq(plans.stripePriceId, stripePriceId));
  return plan ?? null;
}

// Accepts a transaction so it can be called from inside
// createOrganizationWithOwner's transaction (src/lib/organizations.js).
export async function getDefaultPlan(dbOrTx = db) {
  const [plan] = await dbOrTx
    .select()
    .from(plans)
    .where(eq(plans.isDefault, true))
    .limit(1);
  return plan ?? null;
}

function isPaid(priceCents) {
  return priceCents > 0;
}

// Exactly one plan may have isDefault: true — enforced here, not by a DB
// constraint, so "make this the default" is a single obvious write path.
async function setAsDefaultPlan(tx, planId) {
  await tx.update(plans).set({ isDefault: false }).where(ne(plans.id, planId));
  await tx.update(plans).set({ isDefault: true }).where(eq(plans.id, planId));
}

// Free plans (priceCents === 0) never touch Stripe — no Product/Price is
// created, stripeProductId/stripePriceId stay null. This is the single rule
// that decides Stripe involvement, not a separate flag.
export async function createPlan(input) {
  const {
    key,
    name,
    description = null,
    priceCents = 0,
    currency = "brl",
    interval = null,
    trialDays = 0,
    features = [],
    limits = {},
    active = true,
    isDefault = false,
    sortOrder = 0,
  } = input;

  let stripeProductId = null;
  let stripePriceId = null;

  if (isPaid(priceCents)) {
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

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .insert(plans)
      .values({
        key,
        name,
        description,
        priceCents,
        currency,
        interval: isPaid(priceCents) ? interval : null,
        trialDays,
        stripeProductId,
        stripePriceId,
        features,
        limits,
        active,
        isDefault: false,
        sortOrder,
      })
      .returning();

    if (isDefault) {
      await setAsDefaultPlan(tx, plan.id);
      plan.isDefault = true;
    }

    return plan;
  });
}

// `priceCents`/`currency`/`interval` changing on an already-paid plan
// archives the old Stripe Price and creates a new one — existing
// subscribers keep referencing the archived Price (Stripe does not migrate
// them), a deliberate "grandfather" of current subscribers rather than a
// forced migration. See src/lib/stripe-client.js.
export async function updatePlan(id, input) {
  const existing = await getPlanById(id);
  if (!existing) return null;

  const patch = { ...input };
  const priceChanged =
    ("priceCents" in input && input.priceCents !== existing.priceCents) ||
    ("currency" in input && input.currency !== existing.currency) ||
    ("interval" in input && input.interval !== existing.interval);

  const nextPriceCents = input.priceCents ?? existing.priceCents;
  const nextCurrency = input.currency ?? existing.currency;
  const nextInterval = input.interval ?? existing.interval;

  if (priceChanged) {
    if (isPaid(nextPriceCents) && !isPaid(existing.priceCents)) {
      // Free -> paid: create the Stripe Product+Price for the first time.
      const created = await createStripeProductAndPrice({
        key: existing.key,
        name: input.name ?? existing.name,
        description: input.description ?? existing.description,
        priceCents: nextPriceCents,
        currency: nextCurrency,
        interval: nextInterval,
      });
      patch.stripeProductId = created.productId;
      patch.stripePriceId = created.priceId;
    } else if (isPaid(nextPriceCents) && isPaid(existing.priceCents)) {
      // Paid -> paid, different price: new Price on the same Product,
      // archive the old one.
      const newPriceId = await createNewPriceForPlan(existing.stripeProductId, {
        priceCents: nextPriceCents,
        currency: nextCurrency,
        interval: nextInterval,
      });
      await archiveStripePrice(existing.stripePriceId);
      patch.stripePriceId = newPriceId;
    } else if (!isPaid(nextPriceCents) && isPaid(existing.priceCents)) {
      // Paid -> free: archive both the Price and the Product, clear both ids
      // — nothing keeps them around once the plan stops being sellable.
      // Product first: Stripe refuses to archive a Price still set as its
      // Product's default_price (can happen for a Product created via the
      // Stripe Dashboard rather than this app), and archiving the Product
      // first sidesteps that entirely regardless of how it was created.
      await archiveStripeProduct(existing.stripeProductId);
      await archiveStripePrice(existing.stripePriceId);
      patch.stripeProductId = null;
      patch.stripePriceId = null;
      patch.interval = null;
    }
  } else if (
    existing.stripeProductId &&
    (("name" in input && input.name !== existing.name) ||
      ("description" in input && input.description !== existing.description))
  ) {
    // Products, unlike Prices, are mutable.
    await updateStripeProduct(existing.stripeProductId, {
      name: input.name ?? existing.name,
      description: input.description ?? existing.description,
    });
  }

  const { isDefault, ...rest } = patch;

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .update(plans)
      .set(rest)
      .where(eq(plans.id, id))
      .returning();

    if (isDefault === true) {
      await setAsDefaultPlan(tx, id);
      plan.isDefault = true;
    } else if (isDefault === false) {
      await tx.update(plans).set({ isDefault: false }).where(eq(plans.id, id));
      plan.isDefault = false;
    }

    return plan;
  });
}
