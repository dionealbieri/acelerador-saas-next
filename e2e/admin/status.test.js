const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  findUserByEmail,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");
const { waitForEmail, clearInbox } = require("../helpers/mail");

const PASSWORD = "correct horse battery staple";
const NO_EMAIL_WINDOW_MS = 1_500;

function login(email, password = PASSWORD) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

async function loginAs(email, password = PASSWORD) {
  return extractSessionCookie(await login(email, password));
}

async function staffCookie() {
  const email = `staff-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await createUser({ email, password: PASSWORD, platformRole: "admin" });
  return loginAs(email);
}

function disable(cookie, userId) {
  return fetch(`${BASE_URL}/api/admin/users/${userId}/disable`, {
    method: "POST",
    headers: { cookie },
  });
}

function enable(cookie, userId) {
  return fetch(`${BASE_URL}/api/admin/users/${userId}/enable`, {
    method: "POST",
    headers: { cookie },
  });
}

function me(cookie) {
  return fetch(`${BASE_URL}/api/auth/me`, { headers: { cookie } });
}

describe("Admin: enable/disable a user", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });
  afterAll(closeDb);

  describe("access", () => {
    it("hides both routes from anonymous and regular callers", async () => {
      const id = "00000000-0000-0000-0000-000000000000";
      expect((await disable("", id)).status).toBe(404);
      expect((await enable("", id)).status).toBe(404);

      const email = "regular@example.com";
      await createUser({ email, password: PASSWORD });
      const cookie = await loginAs(email);
      expect((await disable(cookie, id)).status).toBe(404);
      expect((await enable(cookie, id)).status).toBe(404);
    });
  });

  // The item this whole feature exists for (ROADMAP.md, "Admin / backoffice
  // de plataforma"): disabling has to end the session immediately, not wait
  // for it to expire or for the next login.
  it("ends the session on the very next request, not just the next login", async () => {
    const staff = await staffCookie();
    const email = "customer@example.com";
    const user = await createUser({ email, password: PASSWORD });
    const customerCookie = await loginAs(email);

    expect((await me(customerCookie)).status).toBe(200);

    const res = await disable(staff, user.id);
    expect(res.status).toBe(200);

    expect((await me(customerCookie)).status).toBe(401);
  });

  it("blocks a fresh password login while disabled", async () => {
    const staff = await staffCookie();
    const email = "customer2@example.com";
    const user = await createUser({ email, password: PASSWORD });

    await disable(staff, user.id);

    const res = await login(email, PASSWORD);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Account disabled");
  });

  it("restores access on enable", async () => {
    const staff = await staffCookie();
    const email = "customer3@example.com";
    const user = await createUser({ email, password: PASSWORD });

    await disable(staff, user.id);
    expect((await login(email, PASSWORD)).status).toBe(403);

    const res = await enable(staff, user.id);
    expect(res.status).toBe(200);

    const loginRes = await login(email, PASSWORD);
    expect(loginRes.status).toBe(200);

    const cookie = await extractSessionCookie(loginRes);
    expect((await me(cookie)).status).toBe(200);
  });

  it("refuses to let staff disable their own account", async () => {
    const email = `self-${Date.now()}@example.com`;
    await createUser({ email, password: PASSWORD, platformRole: "admin" });
    const cookie = await loginAs(email);
    const self = await findUserByEmail(email);

    const res = await disable(cookie, self.id);
    expect(res.status).toBe(409);

    // Still logged in — the guard fired before anything was written.
    expect((await me(cookie)).status).toBe(200);
  });

  it("also blocks the OTP login path — no code is even sent", async () => {
    const staff = await staffCookie();
    const email = "customer4@example.com";
    const user = await createUser({ email, password: PASSWORD });

    await disable(staff, user.id);

    const res = await fetch(`${BASE_URL}/api/auth/otp/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    // Generic 200, same contract as an unconfirmed or unknown account —
    // this endpoint never confirms which case it hit.
    expect(res.status).toBe(200);
    await expect(waitForEmail(email, NO_EMAIL_WINDOW_MS)).rejects.toThrow();
  });

  it("404s for a user id that doesn't exist", async () => {
    const staff = await staffCookie();
    const id = "00000000-0000-0000-0000-000000000000";

    expect((await disable(staff, id)).status).toBe(404);
    expect((await enable(staff, id)).status).toBe(404);
  });
});
