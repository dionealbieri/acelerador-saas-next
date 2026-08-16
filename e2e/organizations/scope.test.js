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
const UNKNOWN_ORG_ID = "00000000-0000-4000-8000-000000000000";

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function currentOrganization(cookie) {
  return fetch(`${BASE_URL}/api/organizations/current`, {
    headers: { cookie },
  });
}

function switchOrganization(cookie, organizationId) {
  return fetch(`${BASE_URL}/api/organizations/active`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ organizationId }),
  });
}

function listMembers(cookie, organizationId) {
  return fetch(`${BASE_URL}/api/organizations/${organizationId}/members`, {
    headers: { cookie },
  });
}

// The session cookie says *who* is calling; it says nothing about *which
// tenant*. That second half is a separate, unsigned `active_org` cookie —
// a preference, not a credential — and every request re-derives what the
// caller may actually see from the membership rows. These tests exist to
// prove the cookie can't be turned into access: forging it, or keeping one
// pointed at an organization the user isn't in, has to degrade to the
// caller's own default, never to someone else's data.
describe("Organization scoping and the active organization", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("rejects an unauthenticated request for the current organization", async () => {
    const res = await currentOrganization("");
    expect(res.status).toBe(401);
  });

  it("resolves an active organization with no cookie to choose one", async () => {
    const { organization } = await createUserWithOrganization({
      email: "solo@example.com",
      password: PASSWORD,
      name: "Solo Org",
      slug: "solo-org",
    });
    const sessionCookie = await loginAs("solo@example.com");

    const res = await currentOrganization(sessionCookie);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.id).toBe(organization.id);
  });

  describe("switching", () => {
    async function memberOfTwoOrganizations() {
      const { user, organization: first } = await createUserWithOrganization({
        email: "multi@example.com",
        password: PASSWORD,
        name: "First Org",
        slug: "first-org",
      });
      const second = await createOrganization({
        name: "Second Org",
        slug: "second-org",
      });
      await addMember({
        organizationId: second.id,
        userId: user.id,
        role: "member",
      });
      return { user, first, second };
    }

    it("switches to another organization the user belongs to", async () => {
      const { second } = await memberOfTwoOrganizations();
      const sessionCookie = await loginAs("multi@example.com");

      const switchRes = await switchOrganization(sessionCookie, second.id);
      expect(switchRes.status).toBe(200);

      const orgCookie = extractActiveOrgCookie(switchRes);
      const res = await currentOrganization(
        cookieHeader(sessionCookie, orgCookie)
      );
      const body = await res.json();

      expect(body.id).toBe(second.id);
      // Role travels with the membership, not with the user — the same person
      // owns one organization and is a plain member of the other.
      expect(body.role).toBe("member");
    });

    it("refuses to switch to an organization the user doesn't belong to", async () => {
      await memberOfTwoOrganizations();
      const { organization: outsiderOrg } = await createUserWithOrganization({
        email: "outsider@example.com",
        password: PASSWORD,
        name: "Outsider Org",
        slug: "outsider-org",
      });
      const sessionCookie = await loginAs("multi@example.com");

      const res = await switchOrganization(sessionCookie, outsiderOrg.id);

      // 404, not 403: a caller who isn't a member shouldn't be able to tell
      // an organization that exists from one that doesn't.
      expect(res.status).toBe(404);
      expect(res.headers.get("set-cookie")).toBeNull();
    });

    it("falls back to the default when the cookie points at someone else's organization", async () => {
      const { first } = await memberOfTwoOrganizations();
      const { organization: outsiderOrg } = await createUserWithOrganization({
        email: "outsider@example.com",
        password: PASSWORD,
        name: "Outsider Org",
        slug: "outsider-org",
      });
      const sessionCookie = await loginAs("multi@example.com");

      // Hand-written cookie: exactly what an attacker would try, since the
      // value isn't signed and organization ids are guessable from any place
      // they leak (a URL, a support ticket).
      const res = await currentOrganization(
        cookieHeader(sessionCookie, `active_org=${outsiderOrg.id}`)
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.id).toBe(first.id);
    });

    it("falls back to the default when the cookie points at nothing", async () => {
      const { first } = await memberOfTwoOrganizations();
      const sessionCookie = await loginAs("multi@example.com");

      const res = await currentOrganization(
        cookieHeader(sessionCookie, `active_org=${UNKNOWN_ORG_ID}`)
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.id).toBe(first.id);
    });

    it("falls back to the default when the cookie isn't even an id", async () => {
      const { first } = await memberOfTwoOrganizations();
      const sessionCookie = await loginAs("multi@example.com");

      // A malformed uuid reaches the database as a cast error unless the
      // route validates it first — this is the test that says so.
      const res = await currentOrganization(
        cookieHeader(sessionCookie, "active_org=not-a-uuid")
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.id).toBe(first.id);
    });
  });

  describe("org-scoped resources", () => {
    it("serves the members of an organization the caller belongs to", async () => {
      const { user, organization } = await createUserWithOrganization({
        email: "insider@example.com",
        password: PASSWORD,
        name: "Insider Org",
        slug: "insider-org",
      });
      const sessionCookie = await loginAs("insider@example.com");

      const res = await listMembers(sessionCookie, organization.id);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.members).toHaveLength(1);
      expect(body.members[0].userId).toBe(user.id);
      expect(body.members[0].email).toBe("insider@example.com");
      expect(body.members[0].role).toBe("owner");
    });

    it("hides an organization the caller doesn't belong to", async () => {
      await createUserWithOrganization({
        email: "tenant-a@example.com",
        password: PASSWORD,
        name: "Tenant A",
        slug: "tenant-a",
      });
      const { organization: orgB } = await createUserWithOrganization({
        email: "tenant-b@example.com",
        password: PASSWORD,
        name: "Tenant B",
        slug: "tenant-b",
      });
      const sessionCookie = await loginAs("tenant-a@example.com");

      const res = await listMembers(sessionCookie, orgB.id);

      expect(res.status).toBe(404);
    });

    it("rejects an unauthenticated request for an organization's members", async () => {
      const { organization } = await createUserWithOrganization({
        email: "tenant-a@example.com",
        password: PASSWORD,
        name: "Tenant A",
        slug: "tenant-a",
      });

      const res = await fetch(
        `${BASE_URL}/api/organizations/${organization.id}/members`
      );

      expect(res.status).toBe(401);
    });
  });
});
