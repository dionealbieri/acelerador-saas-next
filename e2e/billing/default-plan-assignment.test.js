const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  findUserByEmail,
  findOrganizationsForUser,
  findSubscription,
  findPlanByKey,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";

function signup(email, password = PASSWORD, name = "Test User") {
  return fetch(`${BASE_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
}

// Every organization gets a subscription row from birth, pointing at the
// default plan, with zero Stripe involvement — the common case (a brand-new
// account) never has to touch Stripe (ROADMAP.md "Fase 5.5 — Billing").
describe("Billing: default plan assignment", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("assigns a fresh signup's organization to the seeded default plan with no Stripe customer", async () => {
    const email = "fresh-signup@example.com";
    const res = await signup(email);
    expect(res.status).toBe(201);

    const user = await findUserByEmail(email);
    const [organization] = await findOrganizationsForUser(user.id);
    const subscription = await findSubscription(organization.id);
    const defaultPlan = await findPlanByKey("free");

    expect(subscription).toBeTruthy();
    expect(subscription.planId).toBe(defaultPlan.id);
    expect(subscription.status).toBe("free");
    expect(subscription.stripeCustomerId).toBeNull();
    expect(subscription.stripeSubscriptionId).toBeNull();
  });

  it("assigns the same default plan to an account created by the admin", async () => {
    const staffEmail = "staff@example.com";
    await createUser({
      email: staffEmail,
      password: PASSWORD,
      platformRole: "admin",
    });
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: staffEmail, password: PASSWORD }),
    });
    const cookie = extractSessionCookie(loginRes);

    const email = "admin-created-customer@example.com";
    const res = await fetch(`${BASE_URL}/api/admin/users`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "New Customer", email }),
    });
    expect(res.status).toBe(201);

    const user = await findUserByEmail(email);
    const [organization] = await findOrganizationsForUser(user.id);
    const subscription = await findSubscription(organization.id);
    const defaultPlan = await findPlanByKey("free");

    expect(subscription.planId).toBe(defaultPlan.id);
    expect(subscription.status).toBe("free");
    expect(subscription.stripeCustomerId).toBeNull();
  });
});
