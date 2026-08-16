const { BASE_URL } = require("../config");
const {
  resetDb,
  createUserWithOrganization,
  createPlanRow,
  findSubscription,
  findPlanByKey,
  findStripeEvents,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");
const {
  postWebhook,
  signWebhookPayload,
  buildCheckoutCompletedEvent,
  buildSubscriptionEvent,
  buildSubscriptionDeletedEvent,
  buildInvoicePaymentFailedEvent,
} = require("../helpers/stripe");

const PASSWORD = "correct horse battery staple";

// These handlers (src/lib/billing.js) never call back out to Stripe — they
// only match against `stripeCustomerId`/`stripePriceId` strings already in
// our own DB — so the plans/prices here are inserted directly
// (createPlanRow) with made-up ids instead of going through the real admin
// route. Signing the payload still requires a real STRIPE_SECRET_KEY to
// construct the Stripe client (see e2e/helpers/stripe.js), but no network
// call to Stripe happens in this file.
describe("Billing: Stripe webhook sync", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("checkout.session.completed persists the Stripe customer/subscription ids", async () => {
    const { organization } = await createUserWithOrganization({
      email: "checkout-webhook@example.com",
      password: PASSWORD,
    });
    const plan = await createPlanRow({
      key: "wh-checkout-plan",
      priceCents: 0,
    });

    const event = buildCheckoutCompletedEvent({
      organizationId: organization.id,
      planId: plan.id,
      stripeCustomerId: "cus_fake_checkout",
      stripeSubscriptionId: "sub_fake_checkout",
    });
    const res = await postWebhook(event);
    expect(res.status).toBe(200);

    const subscription = await findSubscription(organization.id);
    expect(subscription.stripeCustomerId).toBe("cus_fake_checkout");
    expect(subscription.stripeSubscriptionId).toBe("sub_fake_checkout");
  });

  it("customer.subscription.updated moves the org to the plan matching the event's price", async () => {
    const planA = await createPlanRow({
      key: "wh-plan-a",
      priceCents: 4900,
      interval: "month",
      stripePriceId: "price_fake_a",
    });
    const planB = await createPlanRow({
      key: "wh-plan-b",
      priceCents: 9900,
      interval: "month",
      stripePriceId: "price_fake_b",
    });
    const { organization } = await createUserWithOrganization({
      email: "upsert-webhook@example.com",
      password: PASSWORD,
      planId: planA.id,
      subscriptionOverrides: {
        stripeCustomerId: "cus_fake_upsert",
        status: "active",
      },
    });

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const event = buildSubscriptionEvent({
      type: "customer.subscription.updated",
      stripeCustomerId: "cus_fake_upsert",
      stripeSubscriptionId: "sub_fake_upsert",
      priceId: "price_fake_b",
      status: "active",
      currentPeriodEnd: periodEnd,
    });
    const res = await postWebhook(event);
    expect(res.status).toBe(200);

    const subscription = await findSubscription(organization.id);
    expect(subscription.planId).toBe(planB.id);
    expect(subscription.status).toBe("active");
    expect(subscription.currentPeriodEnd.getTime()).toBe(
      Math.floor(periodEnd.getTime() / 1000) * 1000
    );
  });

  it("customer.subscription.deleted downgrades to the default plan but keeps the Stripe customer", async () => {
    const paidPlan = await createPlanRow({
      key: "wh-paid-plan",
      priceCents: 4900,
      interval: "month",
      stripePriceId: "price_fake_deleted",
    });
    const { organization } = await createUserWithOrganization({
      email: "deleted-webhook@example.com",
      password: PASSWORD,
      planId: paidPlan.id,
      subscriptionOverrides: {
        stripeCustomerId: "cus_fake_deleted",
        stripeSubscriptionId: "sub_fake_deleted",
        status: "active",
      },
    });

    const event = buildSubscriptionDeletedEvent({
      stripeCustomerId: "cus_fake_deleted",
      stripeSubscriptionId: "sub_fake_deleted",
    });
    const res = await postWebhook(event);
    expect(res.status).toBe(200);

    const subscription = await findSubscription(organization.id);
    const defaultPlan = await findPlanByKey("free");
    expect(subscription.planId).toBe(defaultPlan.id);
    expect(subscription.status).toBe("free");
    expect(subscription.stripeSubscriptionId).toBeNull();
    expect(subscription.stripeCustomerId).toBe("cus_fake_deleted");
  });

  it("invoice.payment_failed marks the subscription past_due without touching the plan", async () => {
    const plan = await createPlanRow({ key: "wh-failed-plan", priceCents: 0 });
    const { organization } = await createUserWithOrganization({
      email: "failed-webhook@example.com",
      password: PASSWORD,
      planId: plan.id,
      subscriptionOverrides: {
        stripeCustomerId: "cus_fake_failed",
        status: "active",
      },
    });

    const event = buildInvoicePaymentFailedEvent({
      stripeCustomerId: "cus_fake_failed",
    });
    const res = await postWebhook(event);
    expect(res.status).toBe(200);

    const subscription = await findSubscription(organization.id);
    expect(subscription.status).toBe("past_due");
    expect(subscription.planId).toBe(plan.id);
  });

  it("only applies a given event id once, even if delivered twice", async () => {
    const plan = await createPlanRow({
      key: "wh-idempotent-plan",
      priceCents: 0,
    });
    await createUserWithOrganization({
      email: "idempotent-webhook@example.com",
      password: PASSWORD,
      planId: plan.id,
      subscriptionOverrides: {
        stripeCustomerId: "cus_fake_idempotent",
        status: "active",
      },
    });

    const event = buildInvoicePaymentFailedEvent({
      stripeCustomerId: "cus_fake_idempotent",
    });

    const first = await postWebhook(event);
    expect(first.status).toBe(200);
    expect((await first.json()).status).toBe("ok");

    const second = await postWebhook(event);
    expect(second.status).toBe(200);
    expect((await second.json()).status).toBe("already_processed");

    expect(await findStripeEvents(event.id)).toHaveLength(1);
  });

  it("rejects a payload with a signature that doesn't match our webhook secret", async () => {
    const event = buildInvoicePaymentFailedEvent({
      stripeCustomerId: "cus_whoever",
    });
    const { body, signature } = signWebhookPayload(
      event,
      "whsec_totally_wrong_secret"
    );

    const res = await fetch(`${BASE_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
      body,
    });

    expect(res.status).toBe(400);
    expect(await findStripeEvents(event.id)).toHaveLength(0);
  });

  it("never touches a manually-granted feature when the plan sync runs", async () => {
    const planA = await createPlanRow({
      key: "wh-mf-plan-a",
      priceCents: 0,
      features: [],
    });
    const planB = await createPlanRow({
      key: "wh-mf-plan-b",
      priceCents: 4900,
      interval: "month",
      stripePriceId: "price_fake_mf_b",
      features: [],
    });
    const email = "manual-feature-survives@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      manualFeatures: ["read:example"],
      planId: planA.id,
      subscriptionOverrides: {
        stripeCustomerId: "cus_fake_mf",
        status: "active",
      },
    });

    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const cookie = extractSessionCookie(loginRes);
    const protectedRoute = () =>
      fetch(`${BASE_URL}/api/example/protected`, { headers: { cookie } });

    expect((await protectedRoute()).status).toBe(200);

    const event = buildSubscriptionEvent({
      type: "customer.subscription.updated",
      stripeCustomerId: "cus_fake_mf",
      stripeSubscriptionId: "sub_fake_mf",
      priceId: "price_fake_mf_b",
      status: "active",
    });
    expect((await postWebhook(event)).status).toBe(200);

    expect((await protectedRoute()).status).toBe(200);
  });
});
