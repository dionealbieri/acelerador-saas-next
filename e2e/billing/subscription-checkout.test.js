const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  createUserWithOrganization,
  findSubscription,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");
const { retrieveStripeCustomer } = require("../helpers/stripe");

const PASSWORD = "correct horse battery staple";

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

async function staffCookie() {
  const email = `staff-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await createUser({ email, password: PASSWORD, platformRole: "admin" });
  return loginAs(email);
}

// Creates a real paid plan through the real admin route — the only way to
// get a genuine Stripe Price id, which checkout.js needs for a real
// createCheckoutSession call to succeed.
async function createRealPaidPlan(key = `premium-${Date.now()}`) {
  const cookie = await staffCookie();
  const res = await fetch(`${BASE_URL}/api/admin/plans`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      key,
      name: "Premium",
      priceCents: 9900,
      currency: "brl",
      interval: "month",
    }),
  });
  return (await res.json()).plan;
}

function getSubscription(cookie) {
  return fetch(`${BASE_URL}/api/billing/subscription`, { headers: { cookie } });
}

function checkout(cookie, planId) {
  return fetch(`${BASE_URL}/api/billing/checkout`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ planId }),
  });
}

function portal(cookie) {
  return fetch(`${BASE_URL}/api/billing/portal`, {
    method: "POST",
    headers: { cookie },
  });
}

describe("Billing: tenant subscription", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("shows the free plan and status for a fresh organization", async () => {
    const email = "owner@example.com";
    await createUserWithOrganization({ email, password: PASSWORD });
    const cookie = await loginAs(email);

    const res = await getSubscription(cookie);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.plan.key).toBe("free");
    expect(body.subscription.status).toBe("free");
    expect(body.canManageBilling).toBe(true);
    expect(body.availablePlans.length).toBeGreaterThan(0);
  });

  it("blocks checkout for a member, only owners/admins can manage billing", async () => {
    const plan = await createRealPaidPlan();
    const email = "member@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      role: "member",
    });
    const cookie = await loginAs(email);

    const res = await checkout(cookie, plan.id);
    expect(res.status).toBe(403);
  });

  it("starts a real Checkout session and persists a real Stripe customer", async () => {
    const plan = await createRealPaidPlan();
    const email = "owner-checkout@example.com";
    const { organization } = await createUserWithOrganization({
      email,
      password: PASSWORD,
    });
    const cookie = await loginAs(email);

    const res = await checkout(cookie, plan.id);
    expect(res.status).toBe(200);
    const { url } = await res.json();
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);

    const subscription = await findSubscription(organization.id);
    expect(subscription.stripeCustomerId).toBeTruthy();

    const stripeCustomer = await retrieveStripeCustomer(
      subscription.stripeCustomerId
    );
    expect(stripeCustomer.deleted).not.toBe(true);
  });

  it("rejects checkout against an unknown plan", async () => {
    const email = "owner-bad-plan@example.com";
    await createUserWithOrganization({ email, password: PASSWORD });
    const cookie = await loginAs(email);

    const res = await checkout(cookie, "00000000-0000-0000-0000-000000000000");
    expect(res.status).toBe(422);
  });

  it("refuses the billing portal before any checkout", async () => {
    const email = "owner-no-billing@example.com";
    await createUserWithOrganization({ email, password: PASSWORD });
    const cookie = await loginAs(email);

    const res = await portal(cookie);
    expect(res.status).toBe(409);
  });

  it("opens a real portal session once a Stripe customer exists", async () => {
    const plan = await createRealPaidPlan();
    const email = "owner-portal@example.com";
    await createUserWithOrganization({ email, password: PASSWORD });
    const cookie = await loginAs(email);

    // Checkout persists the customer id even before the hosted session is
    // ever completed (see startCheckout, src/lib/billing.js) — that's
    // enough for the portal to work.
    await checkout(cookie, plan.id);

    const res = await portal(cookie);
    expect(res.status).toBe(200);
    const { url } = await res.json();
    expect(url).toMatch(/^https:\/\/billing\.stripe\.com\//);
  });
});
