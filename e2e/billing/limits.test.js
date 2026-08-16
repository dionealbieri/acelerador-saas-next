const { BASE_URL } = require("../config");
const {
  resetDb,
  createUserWithOrganization,
  createPlanRow,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function limitedRoute(cookie, currentCount) {
  return fetch(`${BASE_URL}/api/example/limited?currentCount=${currentCount}`, {
    headers: { cookie },
  });
}

// GET /api/example/limited is the reference route for withinLimit()
// (src/lib/limits.js) — mirrors what e2e/organizations/authorization.test.js
// does for can()/features.
describe("Billing: plan limits via withinLimit()", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("blocks once the current count reaches the plan's limit", async () => {
    const plan = await createPlanRow({
      key: "capped-plan",
      priceCents: 0,
      limits: { exampleItems: 2 },
    });
    const email = "capped@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      planId: plan.id,
    });
    const cookie = await loginAs(email);

    expect((await limitedRoute(cookie, 0)).status).toBe(200);
    expect((await limitedRoute(cookie, 1)).status).toBe(200);
    expect((await limitedRoute(cookie, 2)).status).toBe(403);
    expect((await limitedRoute(cookie, 3)).status).toBe(403);
  });

  it("never blocks a plan that doesn't mention the resource in `limits`", async () => {
    const plan = await createPlanRow({
      key: "unlimited-plan",
      priceCents: 9900,
      interval: "month",
      limits: {},
    });
    const email = "unlimited@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      planId: plan.id,
    });
    const cookie = await loginAs(email);

    expect((await limitedRoute(cookie, 0)).status).toBe(200);
    expect((await limitedRoute(cookie, 1_000_000)).status).toBe(200);
  });

  it("rejects the route without a session", async () => {
    const res = await fetch(`${BASE_URL}/api/example/limited?currentCount=0`);
    expect(res.status).toBe(401);
  });
});
