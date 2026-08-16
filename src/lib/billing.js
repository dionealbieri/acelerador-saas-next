import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { subscriptions, organizations, stripeEvents } from "@/db/schema";
import {
  getPlanById,
  getPlanByStripePriceId,
  getDefaultPlan,
} from "@/lib/plans";
import {
  createOrReuseCustomer,
  createCheckoutSession,
  createPortalSession,
} from "@/lib/stripe-client";

// Owns all reads/writes to `subscriptions` — the Stripe half of every
// operation here goes through src/lib/stripe-client.js, never `stripe`
// directly.

export async function getSubscriptionForOrganization(organizationId) {
  const [subscription] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId));

  if (!subscription) return null;

  const plan = await getPlanById(subscription.planId);
  return { subscription, plan };
}

// Creates/reuses the Stripe customer and persists its id *before*
// redirecting to Checkout — so a retried request never creates a duplicate
// Stripe customer for the same organization.
export async function startCheckout({
  organizationId,
  planId,
  callerEmail,
  successUrl,
  cancelUrl,
}) {
  const plan = await getPlanById(planId);
  if (!plan || !plan.active || !plan.stripePriceId) {
    return { error: "invalid_plan" };
  }

  const [organization] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId));

  const [subscription] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId));

  if (subscription?.planId === planId) {
    return { error: "already_subscribed" };
  }

  const stripeCustomerId = await createOrReuseCustomer({
    stripeCustomerId: subscription?.stripeCustomerId ?? null,
    email: callerEmail,
    organizationName: organization.name,
    organizationId,
  });

  if (stripeCustomerId !== subscription?.stripeCustomerId) {
    await db
      .update(subscriptions)
      .set({ stripeCustomerId })
      .where(eq(subscriptions.organizationId, organizationId));
  }

  const url = await createCheckoutSession({
    customerId: stripeCustomerId,
    priceId: plan.stripePriceId,
    trialDays: plan.trialDays,
    organizationId,
    planId: plan.id,
    successUrl,
    cancelUrl,
  });

  return { url };
}

export async function startPortalSession({ organizationId, returnUrl }) {
  const [subscription] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId));

  if (!subscription?.stripeCustomerId) {
    return { error: "no_billing_account" };
  }

  const url = await createPortalSession({
    customerId: subscription.stripeCustomerId,
    returnUrl,
  });

  return { url };
}

// The insert-with-onConflictDoNothing IS the idempotency check: Stripe
// delivers at-least-once, so the same event id can arrive more than once
// (timeouts, manual redelivery). Returns true only the first time an event
// id is seen.
export async function isNewStripeEvent(event) {
  const [row] = await db
    .insert(stripeEvents)
    .values({ stripeEventId: event.id, type: event.type })
    .onConflictDoNothing({ target: stripeEvents.stripeEventId })
    .returning();

  return Boolean(row);
}

// client_reference_id carries the organizationId set at Checkout creation
// (see startCheckout). Doesn't set planId/status/currentPeriodEnd — those
// come from the customer.subscription.* event Stripe fires in the same
// batch, so only one handler computes that derived state.
export async function handleCheckoutCompleted(event) {
  const session = event.data.object;
  const organizationId = session.client_reference_id;
  if (!organizationId) return;

  await db
    .update(subscriptions)
    .set({
      stripeCustomerId: session.customer,
      stripeSubscriptionId: session.subscription,
    })
    .where(eq(subscriptions.organizationId, organizationId));
}

// Handles both customer.subscription.created and .updated — same shape,
// same result. The org is located via stripeCustomerId, since this event
// doesn't carry client_reference_id/metadata the way checkout.session does.
export async function handleSubscriptionUpsert(event) {
  const subscription = event.data.object;
  const priceId = subscription.items?.data?.[0]?.price?.id;
  const plan = priceId ? await getPlanByStripePriceId(priceId) : null;
  if (!plan) return;

  await db
    .update(subscriptions)
    .set({
      planId: plan.id,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      currentPeriodEnd: subscription.current_period_end
        ? new Date(subscription.current_period_end * 1000)
        : null,
      cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
      trialEndsAt: subscription.trial_end
        ? new Date(subscription.trial_end * 1000)
        : null,
    })
    .where(eq(subscriptions.stripeCustomerId, subscription.customer));
}

// Fires once Stripe's retry schedule gives up or an immediate cancel
// happens. Downgrades the org back to the default Free plan, keeping the
// "every org always has exactly one plan" invariant with no special-casing
// anywhere else. stripeCustomerId is deliberately kept (not nulled) so a
// future re-subscribe reuses the same Stripe customer.
export async function handleSubscriptionDeleted(event) {
  const subscription = event.data.object;
  const defaultPlan = await getDefaultPlan();
  if (!defaultPlan) return;

  await db
    .update(subscriptions)
    .set({
      planId: defaultPlan.id,
      status: "free",
      stripeSubscriptionId: null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      trialEndsAt: null,
    })
    .where(eq(subscriptions.stripeCustomerId, subscription.customer));
}

// Informational only: surfaces a warning in the tenant /billing page.
// Doesn't touch planId/features — Stripe's own Smart Retries own the grace
// period, and customer.subscription.deleted is what actually revokes access
// once every retry fails. Avoids the app maintaining its own retry clock in
// parallel with Stripe's.
export async function handlePaymentFailed(event) {
  const invoice = event.data.object;

  await db
    .update(subscriptions)
    .set({ status: "past_due" })
    .where(eq(subscriptions.stripeCustomerId, invoice.customer));
}
