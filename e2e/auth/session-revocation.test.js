const { BASE_URL } = require("../config");
const { resetDb, createUser, closeDb } = require("../helpers/db");
const {
  waitForEmail,
  clearInbox,
  extractTokenFromLink,
  extractOtpCode,
} = require("../helpers/mail");
const { extractSessionCookie } = require("../helpers/cookies");

function login(email, password) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

function me(sessionCookie) {
  return fetch(`${BASE_URL}/api/auth/me`, {
    headers: { cookie: sessionCookie },
  });
}

function forgotPassword(email) {
  return fetch(`${BASE_URL}/api/auth/password/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

function resetPassword(token, password) {
  return fetch(`${BASE_URL}/api/auth/password/reset`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
}

function changePassword(sessionCookie, body) {
  return fetch(`${BASE_URL}/api/auth/password/change`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(sessionCookie ? { cookie: sessionCookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function loggedInSession(email, password) {
  return extractSessionCookie(await login(email, password));
}

// The session is a stateless signed cookie, so a reset that doesn't revoke
// anything is theatre: whoever took the account keeps the cookie they already
// hold for the remaining 7 days of the TTL. These tests pin the contract the
// session epoch has to satisfy (ROADMAP.md, Fase 4.5) — they say nothing
// about *how* it's stored.
describe("Session revocation", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  it("stops accepting a session issued before a password reset", async () => {
    const email = "revoke-reset@example.com";
    const oldPassword = "correct horse battery staple";
    const newPassword = "a whole different passphrase";

    await createUser({ email, password: oldPassword, confirmed: true });
    const staleSession = await loggedInSession(email, oldPassword);
    expect((await me(staleSession)).status).toBe(200);

    await forgotPassword(email);
    const token = extractTokenFromLink(await waitForEmail(email));
    expect((await resetPassword(token, newPassword)).status).toBe(200);

    expect((await me(staleSession)).status).toBe(401);

    // And the account is usable again right after, with a fresh login.
    const freshSession = await loggedInSession(email, newPassword);
    expect((await me(freshSession)).status).toBe(200);
  });

  it("revokes a session that came from an OTP login, not just from a password login", async () => {
    const email = "revoke-otp-session@example.com";
    const password = "correct horse battery staple";
    await createUser({ email, password, confirmed: true });

    await fetch(`${BASE_URL}/api/auth/otp/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const code = extractOtpCode(await waitForEmail(email));
    const verifyRes = await fetch(`${BASE_URL}/api/auth/otp/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    const staleSession = extractSessionCookie(verifyRes);
    expect((await me(staleSession)).status).toBe(200);

    await clearInbox();
    await forgotPassword(email);
    const token = extractTokenFromLink(await waitForEmail(email));
    await resetPassword(token, "a whole different passphrase");

    expect((await me(staleSession)).status).toBe(401);
  });

  it("leaves other users' sessions alone", async () => {
    const target = "revoke-target@example.com";
    const bystander = "revoke-bystander@example.com";
    const password = "correct horse battery staple";

    await createUser({ email: target, password, confirmed: true });
    await createUser({ email: bystander, password, confirmed: true });
    const bystanderSession = await loggedInSession(bystander, password);

    await forgotPassword(target);
    const token = extractTokenFromLink(await waitForEmail(target));
    await resetPassword(token, "a whole different passphrase");

    expect((await me(bystanderSession)).status).toBe(200);
  });

  describe("password change", () => {
    it("changes the password and revokes the sessions that existed before it", async () => {
      const email = "change-password@example.com";
      const oldPassword = "correct horse battery staple";
      const newPassword = "a whole different passphrase";

      await createUser({ email, password: oldPassword, confirmed: true });
      const otherDevice = await loggedInSession(email, oldPassword);
      const session = await loggedInSession(email, oldPassword);

      const res = await changePassword(session, {
        currentPassword: oldPassword,
        password: newPassword,
      });
      expect(res.status).toBe(200);

      // The session that performed the change is re-issued in the response:
      // revoking every session and logging the user out of the tab they're
      // acting in would be the wrong reading of "encerrar sessões".
      const reissued = extractSessionCookie(res);
      expect((await me(reissued)).status).toBe(200);

      expect((await me(session)).status).toBe(401);
      expect((await me(otherDevice)).status).toBe(401);

      expect((await login(email, newPassword)).status).toBe(200);
      expect((await login(email, oldPassword)).status).toBe(401);
    });

    it("rejects a change that doesn't prove the current password", async () => {
      const email = "change-wrong-current@example.com";
      const password = "correct horse battery staple";
      await createUser({ email, password, confirmed: true });
      const session = await loggedInSession(email, password);

      const res = await changePassword(session, {
        currentPassword: "not-the-current-one",
        password: "should-not-take",
      });
      expect(res.status).toBe(403);

      expect((await me(session)).status).toBe(200);
      expect((await login(email, password)).status).toBe(200);
      expect((await login(email, "should-not-take")).status).toBe(401);
    });

    it("rejects a change without a session", async () => {
      const res = await changePassword(null, {
        currentPassword: "correct horse battery staple",
        password: "irrelevant",
      });
      expect(res.status).toBe(401);
    });

    it("rejects a change missing its required fields", async () => {
      const email = "change-missing-fields@example.com";
      const password = "correct horse battery staple";
      await createUser({ email, password, confirmed: true });
      const session = await loggedInSession(email, password);

      expect(
        (await changePassword(session, { password: "new-one" })).status
      ).toBe(422);
      expect(
        (await changePassword(session, { currentPassword: password })).status
      ).toBe(422);
    });

    it("rejects a GET", async () => {
      expect((await fetch(`${BASE_URL}/api/auth/password/change`)).status).toBe(
        405
      );
    });
  });
});
