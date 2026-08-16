const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  findPlanByKey,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");
const { retrieveStripePrice } = require("../helpers/stripe");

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

function listPlans(cookie = "") {
  return fetch(`${BASE_URL}/api/admin/plans`, { headers: { cookie } });
}

function createPlan(cookie, body) {
  return fetch(`${BASE_URL}/api/admin/plans`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function updatePlan(cookie, id, body) {
  return fetch(`${BASE_URL}/api/admin/plans/${id}`, {
    method: "PATCH",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Requires a real Stripe test-mode key (STRIPE_SECRET_KEY) — plan creation
// for a paid plan makes a real network call to Stripe's test API, and these
// tests read the result back the same way (no mocking, see
// e2e/helpers/stripe.js).
describe("Admin: plan configurator", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  describe("access", () => {
    it("hides every /api/admin/plans route from anonymous and regular callers", async () => {
      expect((await listPlans()).status).toBe(404);

      const email = "regular@example.com";
      await createUser({ email, password: PASSWORD });
      const cookie = await loginAs(email);
      expect((await listPlans(cookie)).status).toBe(404);
      expect(
        (await createPlan(cookie, { key: "x", name: "X", priceCents: 0 }))
          .status
      ).toBe(404);
    });
  });

  describe("creating a plan", () => {
    it("creates a free plan with no Stripe objects at all", async () => {
      const cookie = await staffCookie();

      const res = await createPlan(cookie, {
        key: "starter",
        name: "Starter",
        priceCents: 0,
        limits: { exampleItems: 10 },
      });
      expect(res.status).toBe(201);
      const { plan } = await res.json();

      expect(plan.stripeProductId).toBeNull();
      expect(plan.stripePriceId).toBeNull();
    });

    it("creates a paid plan with a real Stripe Product and Price", async () => {
      const cookie = await staffCookie();

      const res = await createPlan(cookie, {
        key: "premium",
        name: "Premium",
        priceCents: 9900,
        currency: "brl",
        interval: "month",
      });
      expect(res.status).toBe(201);
      const { plan } = await res.json();

      expect(plan.stripeProductId).toBeTruthy();
      expect(plan.stripePriceId).toBeTruthy();

      const stripePrice = await retrieveStripePrice(plan.stripePriceId);
      expect(stripePrice.unit_amount).toBe(9900);
      expect(stripePrice.currency).toBe("brl");
      expect(stripePrice.recurring.interval).toBe("month");
    });

    it("rejects a paid plan with no interval", async () => {
      const cookie = await staffCookie();
      const res = await createPlan(cookie, {
        key: "no-interval",
        name: "No Interval",
        priceCents: 5000,
      });
      expect(res.status).toBe(422);
    });

    it("rejects a duplicate key with 409", async () => {
      const cookie = await staffCookie();
      await createPlan(cookie, { key: "dup", name: "Dup", priceCents: 0 });

      const res = await createPlan(cookie, {
        key: "dup",
        name: "Dup Again",
        priceCents: 0,
      });
      expect(res.status).toBe(409);
    });
  });

  describe("updating a plan", () => {
    it("archives the old Stripe Price and creates a new one when the price changes", async () => {
      const cookie = await staffCookie();
      const created = await (
        await createPlan(cookie, {
          key: "pro",
          name: "Pro",
          priceCents: 4900,
          interval: "month",
        })
      ).json();
      const oldPriceId = created.plan.stripePriceId;

      const res = await updatePlan(cookie, created.plan.id, {
        priceCents: 7900,
      });
      expect(res.status).toBe(200);
      const { plan } = await res.json();

      expect(plan.stripePriceId).not.toBe(oldPriceId);

      const oldPrice = await retrieveStripePrice(oldPriceId);
      expect(oldPrice.active).toBe(false);

      const newPrice = await retrieveStripePrice(plan.stripePriceId);
      expect(newPrice.active).toBe(true);
      expect(newPrice.unit_amount).toBe(7900);
    });

    it("enforces exactly one default plan", async () => {
      const cookie = await staffCookie();
      const originalDefault = await findPlanByKey("free");

      const created = await (
        await createPlan(cookie, {
          key: "second",
          name: "Second",
          priceCents: 0,
        })
      ).json();

      const res = await updatePlan(cookie, created.plan.id, {
        isDefault: true,
      });
      expect(res.status).toBe(200);
      expect((await res.json()).plan.isDefault).toBe(true);

      const nowStale = await (await listPlans(cookie)).json();
      const stillMarkedDefault = nowStale.items.find(
        (item) => item.id === originalDefault.id
      );
      expect(stillMarkedDefault.isDefault).toBe(false);
    });

    it("404s for an id that doesn't exist", async () => {
      const cookie = await staffCookie();
      const res = await updatePlan(
        cookie,
        "00000000-0000-0000-0000-000000000000",
        { active: false }
      );
      expect(res.status).toBe(404);
    });
  });
});
