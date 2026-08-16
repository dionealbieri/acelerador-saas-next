const { randomBytes } = require("node:crypto");
const { BASE_URL } = require("../config");
const { stripeClient } = require("../../src/lib/stripe-client.js");

// No Stripe CLI, no mock server — the same "no mocking, real HTTP" rule the
// rest of the E2E suite follows (see ROADMAP.md "Testes"). Requests that
// legitimately call Stripe (creating a plan's Product+Price, a checkout
// session, a customer) go over the real network against Stripe's test-mode
// API, using STRIPE_SECRET_KEY from the environment (e2e/setup/load-env.js).
// Webhook delivery is the one thing that can't come from the real Stripe
// dashboard in an automated suite, so events are built here and signed
// locally with the real STRIPE_WEBHOOK_SECRET, then POSTed straight to our
// own route — the app's signature verification still runs for real, only
// the "Stripe sent this" part is synthetic.
//
// Guard against the one truly dangerous mistake: STRIPE_SECRET_KEY pointing
// at a *live* account. Test-mode keys always start with "sk_test_" — a
// live key here would mean this whole suite creates real Products, real
// Prices, real Customers, real Checkout Sessions against production Stripe.
// Fails at require-time, before any billing test file gets a chance to make
// a single call, and before jest even reports which test "failed".
const secretKey = process.env.STRIPE_SECRET_KEY;
if (secretKey && !secretKey.startsWith("sk_test_")) {
  throw new Error(
    "STRIPE_SECRET_KEY does not look like a Stripe test-mode key (must start with " +
      '"sk_test_") — refusing to run e2e/billing against what looks like a live ' +
      "Stripe account. Use a test-mode secret key for local dev/E2E (see .env.example)."
  );
}

function eventId() {
  return `evt_test_${randomBytes(12).toString("hex")}`;
}

function toUnixSeconds(date) {
  return Math.floor(date.getTime() / 1000);
}

function signWebhookPayload(event, secret = process.env.STRIPE_WEBHOOK_SECRET) {
  const body = JSON.stringify(event);
  const signature = stripeClient().webhooks.generateTestHeaderString({
    payload: body,
    secret,
  });
  return { body, signature };
}

// Signs and POSTs in one call — what every webhook test actually wants.
// Pass an already-built event object (see the builders below), or a raw
// object for the "bad signature"/unknown-type cases.
function postWebhook(event, { secret } = {}) {
  const { body, signature } = signWebhookPayload(event, secret);
  return fetch(`${BASE_URL}/api/webhooks/stripe`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
    body,
  });
}

function buildCheckoutCompletedEvent({
  organizationId,
  planId,
  stripeCustomerId,
  stripeSubscriptionId,
}) {
  return {
    id: eventId(),
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: `cs_test_${randomBytes(8).toString("hex")}`,
        object: "checkout.session",
        client_reference_id: organizationId,
        customer: stripeCustomerId,
        subscription: stripeSubscriptionId,
        metadata: { organizationId, planId },
      },
    },
  };
}

// Covers both customer.subscription.created and .updated — same shape,
// `type` picks which. `priceId` must be a real Stripe Price id (created
// through the real admin plan route) for handleSubscriptionUpsert to
// resolve it back to one of our plans.
function buildSubscriptionEvent({
  type,
  stripeCustomerId,
  stripeSubscriptionId,
  priceId,
  status,
  currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  cancelAtPeriodEnd = false,
  trialEnd = null,
}) {
  return {
    id: eventId(),
    object: "event",
    type,
    data: {
      object: {
        id: stripeSubscriptionId,
        object: "subscription",
        customer: stripeCustomerId,
        status,
        current_period_end: toUnixSeconds(currentPeriodEnd),
        cancel_at_period_end: cancelAtPeriodEnd,
        trial_end: trialEnd ? toUnixSeconds(trialEnd) : null,
        items: { data: [{ price: { id: priceId } }] },
      },
    },
  };
}

function buildSubscriptionDeletedEvent({
  stripeCustomerId,
  stripeSubscriptionId,
}) {
  return {
    id: eventId(),
    object: "event",
    type: "customer.subscription.deleted",
    data: {
      object: {
        id: stripeSubscriptionId,
        object: "subscription",
        customer: stripeCustomerId,
        status: "canceled",
      },
    },
  };
}

function buildInvoicePaymentFailedEvent({ stripeCustomerId }) {
  return {
    id: eventId(),
    object: "event",
    type: "invoice.payment_failed",
    data: {
      object: {
        id: `in_test_${randomBytes(8).toString("hex")}`,
        object: "invoice",
        customer: stripeCustomerId,
      },
    },
  };
}

// Real reads against Stripe's test-mode API — how a test proves a plan's
// admin route actually created/archived a Price, or that a checkout
// actually created a Customer, rather than trusting our own DB alone.
function retrieveStripePrice(priceId) {
  return stripeClient().prices.retrieve(priceId);
}

function retrieveStripeCustomer(customerId) {
  return stripeClient().customers.retrieve(customerId);
}

module.exports = {
  signWebhookPayload,
  postWebhook,
  buildCheckoutCompletedEvent,
  buildSubscriptionEvent,
  buildSubscriptionDeletedEvent,
  buildInvoicePaymentFailedEvent,
  retrieveStripePrice,
  retrieveStripeCustomer,
};
