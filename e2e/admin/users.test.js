const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  createUserWithOrganization,
  createPlanRow,
  findUserByEmail,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");
const {
  waitForEmail,
  clearInbox,
  extractTokenFromLink,
} = require("../helpers/mail");

const PASSWORD = "correct horse battery staple";
const NO_EMAIL_WINDOW_MS = 1_500;

async function login(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return res;
}

async function loginAs(email, password = PASSWORD) {
  return extractSessionCookie(await login(email, password));
}

// Every test that isn't about access itself needs a staff session to get
// past `requireStaff` first.
async function staffCookie() {
  const email = `staff-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await createUser({ email, password: PASSWORD, platformRole: "admin" });
  return loginAs(email);
}

function listUsers(cookie, query = "") {
  return fetch(`${BASE_URL}/api/admin/users${query}`, {
    headers: { cookie },
  });
}

function createAccount(cookie, body) {
  return fetch(`${BASE_URL}/api/admin/users`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function resend(cookie, userId) {
  return fetch(`${BASE_URL}/api/admin/users/${userId}/resend`, {
    method: "POST",
    headers: { cookie },
  });
}

function setupAccount(token, password) {
  return fetch(`${BASE_URL}/api/auth/account-setup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
}

describe("Admin: user management", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  // Same reasoning as e2e/admin/access.test.js, applied to every route this
  // slice adds: a regular user and an anonymous caller can't even tell the
  // family of routes exists.
  describe("access", () => {
    it("hides the users list from anonymous and regular callers", async () => {
      expect((await listUsers("")).status).toBe(404);

      const email = "regular@example.com";
      await createUser({ email, password: PASSWORD });
      expect((await listUsers(await loginAs(email))).status).toBe(404);
    });

    it("hides account creation and resend the same way", async () => {
      const body = { name: "Nobody", email: "nobody@example.com" };
      expect((await createAccount("", body)).status).toBe(404);

      const id = "00000000-0000-0000-0000-000000000000";
      expect((await resend("", id)).status).toBe(404);
    });
  });

  describe("creating an account", () => {
    it("lets the invitee set a password and log in, confirmed without the usual double opt-in", async () => {
      const cookie = await staffCookie();
      const email = "new-customer@example.com";

      const res = await createAccount(cookie, { name: "New Customer", email });
      expect(res.status).toBe(201);
      expect((await res.json()).name).toBe("New Customer");

      const token = extractTokenFromLink(await waitForEmail(email));
      const setupRes = await setupAccount(token, "a brand new password");
      expect(setupRes.status).toBe(200);

      const user = await findUserByEmail(email);
      expect(user.confirmedAt).not.toBeNull();

      expect((await login(email, "a brand new password")).status).toBe(200);
    });

    it("rejects a duplicate email with 409", async () => {
      const cookie = await staffCookie();
      await createUser({ email: "dup@example.com", password: PASSWORD });

      const res = await createAccount(cookie, {
        name: "Duplicate",
        email: "dup@example.com",
      });
      expect(res.status).toBe(409);
    });

    it("rejects a request missing the email", async () => {
      const cookie = await staffCookie();
      const res = await createAccount(cookie, { name: "No Email" });
      expect(res.status).toBe(422);
    });

    it("rejects a request missing the name", async () => {
      const cookie = await staffCookie();
      const res = await createAccount(cookie, { email: "no-name@example.com" });
      expect(res.status).toBe(422);
    });
  });

  describe("resend", () => {
    it("sends a fresh setup link for an admin-created account still pending", async () => {
      const cookie = await staffCookie();
      const email = "pending-admin@example.com";
      await createAccount(cookie, { name: "Pending Admin", email });
      const firstToken = extractTokenFromLink(await waitForEmail(email));
      await clearInbox();

      const user = await findUserByEmail(email);
      const res = await resend(cookie, user.id);
      expect(res.status).toBe(200);
      expect((await res.json()).status).toBe("setup_link_sent");

      const secondToken = extractTokenFromLink(await waitForEmail(email));
      expect(secondToken).not.toBe(firstToken);

      // The old link is dead — same "resend replaces" rule as every other
      // token in the app.
      expect((await setupAccount(firstToken, "whatever password")).status).toBe(
        400
      );
      expect(
        (await setupAccount(secondToken, "a brand new password")).status
      ).toBe(200);
    });

    it("sends the normal confirmation email for a self-signup account stuck on the double opt-in", async () => {
      const cookie = await staffCookie();
      const email = "pending-selfsignup@example.com";
      await createUser({ email, password: PASSWORD, confirmed: false });

      const res = await resend(cookie, (await findUserByEmail(email)).id);
      expect(res.status).toBe(200);
      expect((await res.json()).status).toBe("confirmation_sent");

      await waitForEmail(email);
    });

    it("sends a password reset on the customer's behalf for an already-confirmed account", async () => {
      const cookie = await staffCookie();
      const email = "active-customer@example.com";
      await createUser({ email, password: PASSWORD, confirmed: true });

      const res = await resend(cookie, (await findUserByEmail(email)).id);
      expect(res.status).toBe(200);
      expect((await res.json()).status).toBe("password_reset_sent");

      await waitForEmail(email);
    });

    it("404s for an id that doesn't exist", async () => {
      const cookie = await staffCookie();
      const id = "00000000-0000-0000-0000-000000000000";

      const res = await resend(cookie, id);
      expect(res.status).toBe(404);
      await expect(
        waitForEmail("nobody@example.com", NO_EMAIL_WINDOW_MS)
      ).rejects.toThrow();
    });
  });

  describe("listing", () => {
    it("finds a user by a partial email match", async () => {
      const cookie = await staffCookie();
      await createUser({ email: "alice@example.com", password: PASSWORD });
      await createUser({ email: "bob@example.com", password: PASSWORD });

      const res = await listUsers(cookie, "?q=alice");
      const body = await res.json();

      expect(body.items.map((item) => item.email)).toEqual([
        "alice@example.com",
      ]);
    });

    it("surfaces confirmedAt and lastLoginAt, updating the latter after a login", async () => {
      const cookie = await staffCookie();
      const email = "never-logged-in@example.com";
      await createUser({ email, password: PASSWORD });

      const before = await (
        await listUsers(cookie, "?q=never-logged-in")
      ).json();
      expect(before.items[0].confirmedAt).not.toBeNull();
      expect(before.items[0].lastLoginAt).toBeNull();

      expect((await login(email)).status).toBe(200);

      const after = await (
        await listUsers(cookie, "?q=never-logged-in")
      ).json();
      expect(after.items[0].lastLoginAt).not.toBeNull();
    });

    it("surfaces the plan and renewal date of the user's default organization", async () => {
      const cookie = await staffCookie();
      const plan = await createPlanRow({
        key: "listing-premium",
        name: "Premium",
        priceCents: 4900,
        interval: "month",
      });
      const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const email = "with-plan@example.com";
      await createUserWithOrganization({
        email,
        password: PASSWORD,
        planId: plan.id,
        subscriptionOverrides: {
          status: "active",
          currentPeriodEnd: periodEnd,
        },
      });

      const body = await (await listUsers(cookie, "?q=with-plan")).json();

      expect(body.items[0].planName).toBe("Premium");
      expect(new Date(body.items[0].currentPeriodEnd).getTime()).toBe(
        periodEnd.getTime()
      );
    });

    it("shows no plan/renewal for an account with no organization", async () => {
      // The platform-admin bootstrap account (npm run db:seed) never gets
      // one — staff and tenant membership are orthogonal (see ROADMAP.md
      // "Admin / backoffice de plataforma").
      const cookie = await staffCookie();
      await createUser({ email: "org-less@example.com", password: PASSWORD });

      const body = await (await listUsers(cookie, "?q=org-less")).json();

      expect(body.items[0].planName).toBeNull();
      expect(body.items[0].currentPeriodEnd).toBeNull();
    });

    it("shows the free plan and no renewal date for an org that never paid", async () => {
      const cookie = await staffCookie();
      await createUserWithOrganization({
        email: "free-plan@example.com",
        password: PASSWORD,
      });

      const body = await (await listUsers(cookie, "?q=free-plan")).json();

      expect(body.items[0].planName).toBe("Free");
      expect(body.items[0].currentPeriodEnd).toBeNull();
    });

    it("paginates", async () => {
      const cookie = await staffCookie();
      const email = "paginated@example.com";
      await createUser({ email, password: PASSWORD });

      const body = await (await listUsers(cookie)).json();

      expect(body.page).toBe(1);
      expect(body.pageSize).toBeGreaterThan(0);
      expect(body.total).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(body.items)).toBe(true);
    });
  });
});
