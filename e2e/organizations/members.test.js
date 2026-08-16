const { BASE_URL } = require("../config");
const {
  resetDb,
  createUserWithOrganization,
  createInvitation,
  addMember,
  findUserByEmail,
  findOrganizationsForUser,
  findInvitations,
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
const EMAIL_TEST_TIMEOUT_MS = 15_000;

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function invite(cookie, organizationId, email, role = "member") {
  return fetch(`${BASE_URL}/api/organizations/${organizationId}/invitations`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ email, role }),
  });
}

function acceptInvitation(cookie, token) {
  return fetch(`${BASE_URL}/api/invitations/accept`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

function listMembers(cookie, organizationId) {
  return fetch(`${BASE_URL}/api/organizations/${organizationId}/members`, {
    headers: { cookie },
  });
}

function removeMember(cookie, organizationId, userId) {
  return fetch(
    `${BASE_URL}/api/organizations/${organizationId}/members/${userId}`,
    { method: "DELETE", headers: { cookie } }
  );
}

async function anOwner(email = "owner@example.com") {
  const { user, organization } = await createUserWithOrganization({
    email,
    password: PASSWORD,
    name: "Owner Org",
    slug: "owner-org",
    role: "owner",
  });
  return { user, organization, cookie: await loginAs(email) };
}

// Inviting is what turns "one user, one organization" into a real tenant:
// a second person reaching the same data through their own account. The
// invitation token is the only thing standing between those two facts, so
// most of this file is about the states that token can be in — expired,
// already spent, addressed to someone else — and about who is allowed to
// mint one in the first place.
//
// Accepting requires a session: an invited address with no account signs up
// through the normal flow first (see ROADMAP.md "Multi-tenancy"), so the
// invite never becomes a second, parallel way to create an account.
describe("Organization members and invitations", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  describe("inviting", () => {
    it(
      "emails an invitation with a token when the owner invites someone",
      async () => {
        const { organization, cookie } = await anOwner();

        const res = await invite(
          cookie,
          organization.id,
          "invitee@example.com"
        );
        const body = await res.json();

        expect(res.status).toBe(201);
        expect(body.email).toBe("invitee@example.com");
        expect(body.role).toBe("member");

        const [invitation] = await findInvitations(organization.id);
        expect(invitation.email).toBe("invitee@example.com");
        expect(invitation.acceptedAt).toBeNull();
        // Same reasoning as password and confirmation tokens: the column
        // holds a hash, so the raw value only ever exists in the email.
        expect(invitation.tokenHash).not.toContain(" ");
        expect(invitation.tokenHash.length).toBeGreaterThan(0);

        const email = await waitForEmail("invitee@example.com");
        expect(extractTokenFromLink(email).length).toBeGreaterThan(0);
      },
      EMAIL_TEST_TIMEOUT_MS
    );

    it("normalizes the invited address", async () => {
      const { organization, cookie } = await anOwner();

      const res = await invite(
        cookie,
        organization.id,
        "  Invitee@Example.COM  "
      );
      const body = await res.json();

      // `users.email` is canonical (trim + lowercase), and the invite is
      // matched against the accepting user's address — stored raw, the two
      // would never line up.
      expect(res.status).toBe(201);
      expect(body.email).toBe("invitee@example.com");
    });

    it("refuses an invitation from a plain member", async () => {
      const { organization } = await anOwner();
      const { user: plainMember } = await createUserWithOrganization({
        email: "plain@example.com",
        password: PASSWORD,
        name: "Plain Org",
        slug: "plain-org",
      });
      await addMember({
        organizationId: organization.id,
        userId: plainMember.id,
        role: "member",
      });
      const cookie = await loginAs("plain@example.com");

      const res = await invite(cookie, organization.id, "someone@example.com");

      // Managing members is a role question, not a feature one: `features`
      // carries what the *plan* unlocks, `role` carries who administers the
      // tenant (see ROADMAP.md "Multi-tenancy").
      expect(res.status).toBe(403);
      expect(await findInvitations(organization.id)).toHaveLength(0);
    });

    it("hides the organization from a non-member trying to invite", async () => {
      const { organization } = await anOwner();
      await createUserWithOrganization({
        email: "outsider@example.com",
        password: PASSWORD,
        name: "Outsider Org",
        slug: "outsider-org",
      });
      const cookie = await loginAs("outsider@example.com");

      const res = await invite(cookie, organization.id, "someone@example.com");

      expect(res.status).toBe(404);
    });

    it("refuses to invite someone who is already a member", async () => {
      const { organization, cookie } = await anOwner();
      const { user: existing } = await createUserWithOrganization({
        email: "already-in@example.com",
        password: PASSWORD,
        name: "Other Org",
        slug: "other-org",
      });
      await addMember({
        organizationId: organization.id,
        userId: existing.id,
        role: "member",
      });

      const res = await invite(
        cookie,
        organization.id,
        "already-in@example.com"
      );

      expect(res.status).toBe(409);
    });
  });

  describe("accepting", () => {
    it("adds the invitee to the organization without touching their own", async () => {
      const { organization, cookie } = await anOwner();
      const { user: invitee, organization: inviteeOwnOrg } =
        await createUserWithOrganization({
          email: "invitee@example.com",
          password: PASSWORD,
          name: "Invitee Org",
          slug: "invitee-org",
        });
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "invitee@example.com",
      });

      const inviteeCookie = await loginAs("invitee@example.com");
      const res = await acceptInvitation(inviteeCookie, token);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.organizationId).toBe(organization.id);
      expect(body.role).toBe("member");

      // Belonging to a second organization is exactly one extra membership —
      // the invitee keeps owning the one created for them at signup.
      const organizations = await findOrganizationsForUser(invitee.id);
      expect(organizations).toHaveLength(2);
      expect(organizations.find((o) => o.id === inviteeOwnOrg.id).role).toBe(
        "owner"
      );
      expect(organizations.find((o) => o.id === organization.id).role).toBe(
        "member"
      );

      const membersRes = await listMembers(cookie, organization.id);
      const { members } = await membersRes.json();
      expect(members).toHaveLength(2);
    });

    it("marks the invitation as accepted so the token can't be replayed", async () => {
      const { organization } = await anOwner();
      await createUserWithOrganization({
        email: "invitee@example.com",
        password: PASSWORD,
        name: "Invitee Org",
        slug: "invitee-org",
      });
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "invitee@example.com",
      });
      const inviteeCookie = await loginAs("invitee@example.com");

      expect((await acceptInvitation(inviteeCookie, token)).status).toBe(200);
      expect((await acceptInvitation(inviteeCookie, token)).status).toBe(410);

      const [invitation] = await findInvitations(organization.id);
      expect(invitation.acceptedAt).toBeInstanceOf(Date);
    });

    it("rejects an expired invitation", async () => {
      const { organization } = await anOwner();
      await createUserWithOrganization({
        email: "invitee@example.com",
        password: PASSWORD,
        name: "Invitee Org",
        slug: "invitee-org",
      });
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "invitee@example.com",
        expiresAt: new Date(Date.now() - 1000),
      });
      const inviteeCookie = await loginAs("invitee@example.com");

      const res = await acceptInvitation(inviteeCookie, token);

      expect(res.status).toBe(410);
      const invitee = await findUserByEmail("invitee@example.com");
      expect(await findOrganizationsForUser(invitee.id)).toHaveLength(1);
    });

    it("rejects an unknown token", async () => {
      await anOwner();
      await createUserWithOrganization({
        email: "invitee@example.com",
        password: PASSWORD,
        name: "Invitee Org",
        slug: "invitee-org",
      });
      const inviteeCookie = await loginAs("invitee@example.com");

      const res = await acceptInvitation(inviteeCookie, "not-a-real-token");

      expect(res.status).toBe(410);
    });

    it("refuses an invitation addressed to a different person", async () => {
      const { organization } = await anOwner();
      await createUserWithOrganization({
        email: "stranger@example.com",
        password: PASSWORD,
        name: "Stranger Org",
        slug: "stranger-org",
      });
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "invitee@example.com",
      });
      const strangerCookie = await loginAs("stranger@example.com");

      // The token alone can't be the whole credential — it travels by email
      // and gets forwarded. It only works for the address it was issued to.
      const res = await acceptInvitation(strangerCookie, token);

      expect(res.status).toBe(403);
      const stranger = await findUserByEmail("stranger@example.com");
      expect(await findOrganizationsForUser(stranger.id)).toHaveLength(1);
    });

    it("requires a session to accept", async () => {
      const { organization } = await anOwner();
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "nobody@example.com",
      });

      const res = await acceptInvitation("", token);

      expect(res.status).toBe(401);
    });

    it(
      "lets an invited address with no account sign up first, then accept",
      async () => {
        const { organization, cookie } = await anOwner();
        const newcomer = "newcomer@example.com";

        expect((await invite(cookie, organization.id, newcomer)).status).toBe(
          201
        );
        const inviteToken = extractTokenFromLink(await waitForEmail(newcomer));

        // Two emails reach the same address in this flow, and waitForEmail
        // only knows "the most recent one for this address" — without
        // emptying the box here it hands the invite back a second time
        // instead of the confirmation.
        await clearInbox();

        // Signing up mints an organization of their own — the invitation is
        // still pending and untouched by it.
        await fetch(`${BASE_URL}/api/auth/signup`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Newcomer",
            email: newcomer,
            password: PASSWORD,
          }),
        });
        const confirmToken = extractTokenFromLink(await waitForEmail(newcomer));
        await fetch(
          `${BASE_URL}/api/auth/confirm?token=${encodeURIComponent(confirmToken)}`
        );

        const newcomerCookie = await loginAs(newcomer);
        const res = await acceptInvitation(newcomerCookie, inviteToken);

        expect(res.status).toBe(200);
        const user = await findUserByEmail(newcomer);
        const organizations = await findOrganizationsForUser(user.id);
        expect(organizations).toHaveLength(2);
      },
      EMAIL_TEST_TIMEOUT_MS
    );
  });

  describe("removing", () => {
    async function ownerWithMember() {
      const { user: owner, organization, cookie } = await anOwner();
      const { user: member } = await createUserWithOrganization({
        email: "member@example.com",
        password: PASSWORD,
        name: "Member Org",
        slug: "member-org",
      });
      await addMember({
        organizationId: organization.id,
        userId: member.id,
        role: "member",
      });
      return { owner, member, organization, cookie };
    }

    it("removes a member and cuts off their access to the organization", async () => {
      const { member, organization, cookie } = await ownerWithMember();
      const memberCookie = await loginAs("member@example.com");

      expect((await listMembers(memberCookie, organization.id)).status).toBe(
        200
      );

      const res = await removeMember(cookie, organization.id, member.id);
      expect(res.status).toBe(200);

      expect(
        await findMembership({
          organizationId: organization.id,
          userId: member.id,
        })
      ).toBeUndefined();
      // Nothing about the removed user's session changed — access has to die
      // with the membership row, on the very next request.
      expect((await listMembers(memberCookie, organization.id)).status).toBe(
        404
      );
    });

    it("refuses to remove the last owner", async () => {
      const { owner, organization, cookie } = await ownerWithMember();

      const res = await removeMember(cookie, organization.id, owner.id);

      // An organization with members but no owner can't be administered by
      // anyone — no route could ever fix it from the outside.
      expect(res.status).toBe(409);
      expect(
        await findMembership({
          organizationId: organization.id,
          userId: owner.id,
        })
      ).toBeDefined();
    });

    it("refuses to let a plain member remove anyone", async () => {
      const { owner, organization } = await ownerWithMember();
      const memberCookie = await loginAs("member@example.com");

      const res = await removeMember(memberCookie, organization.id, owner.id);

      expect(res.status).toBe(403);
    });

    it("hides the organization from a non-member trying to remove someone", async () => {
      const { owner, organization } = await ownerWithMember();
      await createUserWithOrganization({
        email: "outsider@example.com",
        password: PASSWORD,
        name: "Outsider Org",
        slug: "outsider-org",
      });
      const outsiderCookie = await loginAs("outsider@example.com");

      const res = await removeMember(outsiderCookie, organization.id, owner.id);

      expect(res.status).toBe(404);
    });
  });
});
