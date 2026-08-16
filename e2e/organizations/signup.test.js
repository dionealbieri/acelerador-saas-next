const { BASE_URL } = require("../config");
const {
  resetDb,
  findUserByEmail,
  findOrganizationsForUser,
  findAllOrganizations,
  findMembership,
  closeDb,
} = require("../helpers/db");
const {
  waitForEmail,
  clearInbox,
  extractTokenFromLink,
} = require("../helpers/mail");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";
// waitForEmail polls for 5s, which is exactly Jest's default test timeout —
// without this the helper never gets to report *why* no email arrived.
const EMAIL_TEST_TIMEOUT_MS = 10_000;

function signup(email, password = PASSWORD, name = "Test User") {
  return fetch(`${BASE_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
}

function login(email, password = PASSWORD) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

// A freshly signed-up account is unconfirmed and can't log in, so any fixture
// that needs a *session* has to walk the whole flow: signup → confirmation
// link from the inbox → login. Tests using this one pay the email round-trip
// and need the longer timeout.
async function signupAndLogin(email) {
  await signup(email);
  const token = extractTokenFromLink(await waitForEmail(email));
  await fetch(
    `${BASE_URL}/api/auth/confirm?token=${encodeURIComponent(token)}`
  );
  return extractSessionCookie(await login(email));
}

// Multi-tenancy in this template starts from an invariant, not a screen:
// every user owns at least one organization, created for them at signup. It
// buys the rest of the model — an org-scoped route can assume a tenant
// exists, a second organization is just another membership, and inviting
// someone is adding a row rather than bootstrapping a tenant. These tests pin
// that invariant at the only moment it can be violated: account creation.
describe("Organization created at signup", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  it("creates one organization with the new user as its owner", async () => {
    const email = "founder@example.com";

    const res = await signup(email);
    expect(res.status).toBe(201);

    const user = await findUserByEmail(email);
    const organizations = await findOrganizationsForUser(user.id);

    expect(organizations).toHaveLength(1);
    expect(organizations[0].role).toBe("owner");
    // The name is generated from the message catalog and the slug from the
    // name, so asserting either literal would couple this test to pt-BR copy.
    // What matters here is that both exist.
    expect(typeof organizations[0].name).toBe("string");
    expect(organizations[0].name.length).toBeGreaterThan(0);
    expect(typeof organizations[0].slug).toBe("string");
    expect(organizations[0].slug.length).toBeGreaterThan(0);
  });

  it(
    "serves that organization as the active one on the first login",
    async () => {
      const email = "first-login@example.com";
      const sessionCookie = await signupAndLogin(email);

      // No organization was ever chosen — with a single membership and no
      // active_org cookie, the server still has to resolve one.
      const res = await fetch(`${BASE_URL}/api/organizations/current`, {
        headers: { cookie: sessionCookie },
      });
      const body = await res.json();

      const user = await findUserByEmail(email);
      const [organization] = await findOrganizationsForUser(user.id);

      expect(res.status).toBe(200);
      expect(body.id).toBe(organization.id);
      expect(body.role).toBe("owner");
    },
    EMAIL_TEST_TIMEOUT_MS
  );

  it(
    "lists only the organizations the caller belongs to",
    async () => {
      const sessionCookie = await signupAndLogin("mine@example.com");
      await signup("someone-else@example.com");

      const res = await fetch(`${BASE_URL}/api/organizations`, {
        headers: { cookie: sessionCookie },
      });
      const body = await res.json();

      const mine = await findUserByEmail("mine@example.com");
      const [myOrganization] = await findOrganizationsForUser(mine.id);

      expect(res.status).toBe(200);
      expect(body.organizations).toHaveLength(1);
      expect(body.organizations[0].id).toBe(myOrganization.id);
      expect(body.organizations[0].role).toBe("owner");
    },
    EMAIL_TEST_TIMEOUT_MS
  );

  it("gives distinct slugs to organizations derived from the same name", async () => {
    // Two different mailboxes, same local part — the generated names collide,
    // so the slug (which is unique) can't be a plain slugify of the name.
    await signup("joao@company-a.example.com");
    await signup("joao@company-b.example.com");

    const organizations = await findAllOrganizations();
    const slugs = organizations.map((organization) => organization.slug);

    expect(organizations).toHaveLength(2);
    expect(new Set(slugs).size).toBe(2);
  });

  it("creates no organization when the signup itself fails", async () => {
    const email = "duplicate-founder@example.com";

    expect((await signup(email)).status).toBe(201);
    expect((await signup(email)).status).toBe(409);

    // The user insert and the organization insert have to land in the same
    // transaction, otherwise the rejected duplicate leaves an ownerless
    // organization behind on every retry.
    expect(await findAllOrganizations()).toHaveLength(1);
  });

  it("starts the owner membership with no manually-granted features", async () => {
    // `features` moved from `users` to the membership, so plan-driven
    // permissions (Fase 5) are granted per organization. Nothing grants a
    // *manual* one at signup (Fase 5.5) — an admin does, later; the default
    // plan may still grant its own via `plans.features`.
    const email = "no-features@example.com";
    await signup(email);

    const user = await findUserByEmail(email);
    const [organization] = await findOrganizationsForUser(user.id);
    const membership = await findMembership({
      organizationId: organization.id,
      userId: user.id,
    });

    expect(membership.manualFeatures).toEqual([]);
  });
});
