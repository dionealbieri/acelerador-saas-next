const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  createUserWithOrganization,
  createInvitation,
  findUserByEmail,
  findVerificationTokens,
  findOrganizationsForUser,
  findMembership,
  findInvitations,
  closeDb,
} = require("../helpers/db");
const {
  waitForEmail,
  clearInbox,
  extractConfirmToken,
  extractOtpCode,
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

function confirm(token) {
  return fetch(
    `${BASE_URL}/api/auth/confirm?token=${encodeURIComponent(token)}`
  );
}

function requestOtp(email) {
  return fetch(`${BASE_URL}/api/auth/otp/request`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

function verifyOtp(email, code) {
  return fetch(`${BASE_URL}/api/auth/otp/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
}

// Signup is the only route that mints a confirmation token, and the raw value
// only ever exists in the email — the column holds a hash.
async function confirmFromInbox(email) {
  const token = extractConfirmToken(await waitForEmail(email));
  return confirm(token);
}

// `created_at` answers "when did this row appear"; `updated_at` answers "is
// what I'm holding still current" — the question you actually ask of a row
// that changes after insert (confirmation, and later profile/billing edits on
// `users`). Without it there's no way to order two versions of the same row,
// invalidate a cache, or drive an incremental sync, and the information is
// unrecoverable after the fact: a column added later starts blind on every
// pre-existing row. These tests pin the contract at the persistence layer,
// where it lives — no route exposes these timestamps, and none should have to
// for them to be correct.
describe("Bookkeeping timestamps (created_at / updated_at)", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  describe("users", () => {
    it("stamps updated_at on insert, matching created_at", async () => {
      const email = "stamped-user@example.com";

      await signup(email);
      const user = await findUserByEmail(email);

      expect(user.updatedAt).toBeInstanceOf(Date);
      // A row that has never been updated should read as untouched, not as
      // "updated a few milliseconds after it was created". Both defaults
      // resolving to the same transaction clock is what makes that hold.
      expect(user.updatedAt).toEqual(user.createdAt);
    });

    it(
      "bumps updated_at when the row changes, leaving created_at alone",
      async () => {
        const email = "touched-user@example.com";

        await signup(email);
        const before = await findUserByEmail(email);

        await confirmFromInbox(email);
        const after = await findUserByEmail(email);

        expect(after.confirmedAt).toBeInstanceOf(Date);
        expect(after.updatedAt).toBeInstanceOf(Date);
        expect(after.updatedAt.getTime()).toBeGreaterThan(
          before.updatedAt.getTime()
        );
        expect(after.createdAt).toEqual(before.createdAt);
      },
      EMAIL_TEST_TIMEOUT_MS
    );
  });

  describe("verification tokens", () => {
    it("stamps updated_at on insert, matching created_at", async () => {
      const email = "stamped-token@example.com";

      const { id: userId } = await (await signup(email)).json();
      const [token] = await findVerificationTokens(userId);

      expect(token.updatedAt).toBeInstanceOf(Date);
      expect(token.updatedAt).toEqual(token.createdAt);
    });

    it(
      "bumps updated_at when the token is consumed",
      async () => {
        const email = "consumed-token@example.com";

        await signup(email);
        await confirmFromInbox(email);

        const user = await findUserByEmail(email);
        const [token] = await findVerificationTokens(user.id);

        expect(token.consumedAt).toBeInstanceOf(Date);
        expect(token.updatedAt).toBeInstanceOf(Date);
        expect(token.updatedAt.getTime()).toBeGreaterThan(
          token.createdAt.getTime()
        );
      },
      EMAIL_TEST_TIMEOUT_MS
    );

    // Same column, same mechanism as the confirmation token above — but a
    // different route consuming it. The bump lives in the schema, so this only
    // stays true while every write goes through Drizzle's `.update()`; a route
    // that ever reaches for raw SQL would silently stop stamping.
    it(
      "bumps updated_at when an otp code is verified",
      async () => {
        const email = "consumed-otp@example.com";
        const user = await createUser({
          email,
          password: PASSWORD,
          confirmed: true,
        });

        await requestOtp(email);
        const code = extractOtpCode(await waitForEmail(email));
        await verifyOtp(email, code);

        // `createUser` bypasses signup, so no confirmation token exists —
        // the otp code is the only row for this user.
        const [token] = await findVerificationTokens(user.id);

        expect(token.purpose).toBe("otp_login");
        expect(token.consumedAt).toBeInstanceOf(Date);
        expect(token.updatedAt).toBeInstanceOf(Date);
        expect(token.updatedAt.getTime()).toBeGreaterThan(
          token.createdAt.getTime()
        );
      },
      EMAIL_TEST_TIMEOUT_MS
    );
  });

  // The convention only works without exceptions, so the multi-tenancy tables
  // carry the pair too. `organizations` and `organization_members` have no
  // route that updates them in this slice (renaming an organization and
  // changing a member's role come later), so only the insert stamp is pinned
  // here — the bump assertion joins them when those routes land.
  describe("organizations", () => {
    it("stamps updated_at on insert, matching created_at", async () => {
      const email = "stamped-org@example.com";

      await signup(email);
      const user = await findUserByEmail(email);
      const [organization] = await findOrganizationsForUser(user.id);

      expect(organization.updatedAt).toBeInstanceOf(Date);
      expect(organization.updatedAt).toEqual(organization.createdAt);
    });
  });

  describe("organization members", () => {
    it("stamps updated_at on insert, matching created_at", async () => {
      const email = "stamped-membership@example.com";

      await signup(email);
      const user = await findUserByEmail(email);
      const [organization] = await findOrganizationsForUser(user.id);
      const membership = await findMembership({
        organizationId: organization.id,
        userId: user.id,
      });

      expect(membership.updatedAt).toBeInstanceOf(Date);
      expect(membership.updatedAt).toEqual(membership.createdAt);
    });
  });

  describe("organization invitations", () => {
    it("bumps updated_at when the invitation is accepted", async () => {
      const { organization } = await createUserWithOrganization({
        email: "inviter@example.com",
        password: PASSWORD,
        name: "Inviter Org",
        slug: "inviter-org",
      });
      await createUserWithOrganization({
        email: "invited@example.com",
        password: PASSWORD,
        name: "Invited Org",
        slug: "invited-org",
      });
      const { token } = await createInvitation({
        organizationId: organization.id,
        email: "invited@example.com",
      });

      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "invited@example.com",
          password: PASSWORD,
        }),
      });
      await fetch(`${BASE_URL}/api/invitations/accept`, {
        method: "POST",
        headers: {
          cookie: extractSessionCookie(loginRes),
          "content-type": "application/json",
        },
        body: JSON.stringify({ token }),
      });

      const [invitation] = await findInvitations(organization.id);

      expect(invitation.acceptedAt).toBeInstanceOf(Date);
      expect(invitation.updatedAt.getTime()).toBeGreaterThan(
        invitation.createdAt.getTime()
      );
    });
  });
});
