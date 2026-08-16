const { BASE_URL } = require("../config");
const {
  resetDb,
  createUserWithOrganization,
  createOrganization,
  addMember,
  closeDb,
} = require("../helpers/db");
const {
  extractSessionCookie,
  extractActiveOrgCookie,
  cookieHeader,
} = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function protectedRoute(cookie) {
  return fetch(`${BASE_URL}/api/example/protected`, { headers: { cookie } });
}

// `/api/example/protected` is a minimal reference route gated behind the
// `read:example` feature — it exists only to exercise can(membership,
// "action:resource") against a real HTTP route (see ROADMAP.md
// "Autorização"), since no real feature-gated route exists yet.
//
// Since Fase 4 the features being checked live on the *membership*, not on
// the user: the same account can be on a paid plan in one organization and a
// free one in another, and only the active organization decides what the
// request is allowed to do.
describe("Authorization via can()/features", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("denies access to a route gated by a feature the membership doesn't have", async () => {
    const email = "no-feature@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      name: "No Feature Org",
      slug: "no-feature-org",
      manualFeatures: [],
    });
    const sessionCookie = await loginAs(email);

    const res = await protectedRoute(sessionCookie);

    expect(res.status).toBe(403);
  });

  it("allows access to a route gated by a feature the membership has", async () => {
    const email = "with-feature@example.com";
    await createUserWithOrganization({
      email,
      password: PASSWORD,
      name: "With Feature Org",
      slug: "with-feature-org",
      manualFeatures: ["read:example"],
    });
    const sessionCookie = await loginAs(email);

    const res = await protectedRoute(sessionCookie);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
  });

  it("grants the same user a feature in one organization and not in another", async () => {
    const email = "two-plans@example.com";
    const { user } = await createUserWithOrganization({
      email,
      password: PASSWORD,
      name: "Paid Org",
      slug: "paid-org",
      manualFeatures: ["read:example"],
    });
    const freeOrg = await createOrganization({
      name: "Free Org",
      slug: "free-org",
    });
    await addMember({
      organizationId: freeOrg.id,
      userId: user.id,
      role: "owner",
      manualFeatures: [],
    });
    const sessionCookie = await loginAs(email);

    // Same session, same person — only the active organization changes.
    expect((await protectedRoute(sessionCookie)).status).toBe(200);

    const switchRes = await fetch(`${BASE_URL}/api/organizations/active`, {
      method: "POST",
      headers: { cookie: sessionCookie, "content-type": "application/json" },
      body: JSON.stringify({ organizationId: freeOrg.id }),
    });
    const orgCookie = extractActiveOrgCookie(switchRes);

    expect(
      (await protectedRoute(cookieHeader(sessionCookie, orgCookie))).status
    ).toBe(403);
  });

  it("rejects requests without a session", async () => {
    const res = await fetch(`${BASE_URL}/api/example/protected`);
    expect(res.status).toBe(401);
  });
});
