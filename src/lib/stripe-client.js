import Stripe from "stripe";

// The only file in the app that imports the `stripe` package or reads
// STRIPE_SECRET_KEY — server-only by convention, like every other src/lib
// file (never import this from a client component).
//
// The client is built lazily, not at module load, on purpose: this module is
// imported transitively by src/lib/plans.js -> src/lib/organizations.js,
// which every signup goes through, even on the free plan (which never talks
// to Stripe at all). Constructing `new Stripe(...)` at import time would
// require STRIPE_SECRET_KEY just to run the app locally before a buyer has
// set up billing — the lazy singleton only requires it the first time a
// function here actually runs.
let client = null;

function getClient() {
  if (!client) {
    const apiKey = process.env.STRIPE_SECRET_KEY;
    if (!apiKey) {
      throw new Error("STRIPE_SECRET_KEY is not set — see .env.example");
    }
    client = new Stripe(apiKey);
  }
  return client;
}

// Exposed for callers (e.g. webhook signature verification) that need the
// constructed instance directly instead of one of the wrappers below.
export function stripeClient() {
  return getClient();
}

export async function createStripeProductAndPrice({
  key,
  name,
  description,
  priceCents,
  currency,
  interval,
}) {
  const stripe = getClient();
  const product = await stripe.products.create({
    name,
    description: description || undefined,
    // Ties the Stripe object back to our `plans.key` — lets anyone browsing
    // the Dashboard (or a cleanup script) tell which Products this app
    // created, instead of guessing from the name alone.
    metadata: { planKey: key },
  });
  const price = await stripe.prices.create({
    product: product.id,
    unit_amount: priceCents,
    currency,
    recurring: { interval },
  });
  return { productId: product.id, priceId: price.id };
}

// Stripe Prices are immutable — "editing" a plan's price means creating a
// new Price on the same Product and archiving the old one
// (archiveStripePrice below). Existing subscribers keep referencing the old
// Price at the subscription-item level; only new Checkout Sessions are
// blocked from selecting an archived Price. Deliberate: this "grandfathers"
// existing subscribers rather than force-migrating them, see
// src/lib/plans.js.
export async function createNewPriceForPlan(
  productId,
  { priceCents, currency, interval }
) {
  const stripe = getClient();
  const price = await stripe.prices.create({
    product: productId,
    unit_amount: priceCents,
    currency,
    recurring: { interval },
  });
  return price.id;
}

export async function archiveStripePrice(priceId) {
  const stripe = getClient();
  await stripe.prices.update(priceId, { active: false });
}

// Stripe won't let a Product with any Price attached be hard-deleted
// (`products.del` errors) — archiving is the only way to make it stop
// showing up as active in the Dashboard/API. Used when a plan moves from
// paid to free (src/lib/plans.js) and by the E2E suite's cleanup
// (e2e/helpers/db.js) to keep repeated test runs from piling up real
// Products in the Stripe test-mode account.
export async function archiveStripeProduct(productId) {
  const stripe = getClient();
  await stripe.products.update(productId, { active: false });
}

export async function updateStripeProduct(productId, { name, description }) {
  const stripe = getClient();
  await stripe.products.update(productId, {
    name,
    description: description || undefined,
  });
}

// Reuses the org's existing Stripe customer if it already has one — a
// second checkout must never create a duplicate customer for the same
// organization.
export async function createOrReuseCustomer({
  stripeCustomerId,
  email,
  organizationName,
  organizationId,
}) {
  if (stripeCustomerId) return stripeCustomerId;

  const stripe = getClient();
  const customer = await stripe.customers.create({
    email,
    name: organizationName,
    metadata: { organizationId },
  });
  return customer.id;
}

export async function createCheckoutSession({
  customerId,
  priceId,
  trialDays,
  organizationId,
  planId,
  successUrl,
  cancelUrl,
}) {
  const stripe = getClient();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    subscription_data: trialDays ? { trial_period_days: trialDays } : undefined,
    client_reference_id: organizationId,
    metadata: { organizationId, planId },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });
  return session.url;
}

export async function createPortalSession({ customerId, returnUrl }) {
  const stripe = getClient();
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
  return session.url;
}

// Verifies the `stripe-signature` header against the raw request body — see
// POST /api/webhooks/stripe, the only caller. Throws on a bad signature.
export function constructWebhookEvent(rawBody, signature, secret) {
  const stripe = getClient();
  return stripe.webhooks.constructEvent(rawBody, signature, secret);
}
