const { BASE_URL } = require("../config");
const { resetDb, createUser, closeDb } = require("../helpers/db");
const {
  waitForEmail,
  clearInbox,
  extractConfirmToken,
} = require("../helpers/mail");
const { extractSessionCookie } = require("../helpers/cookies");

function signup(email, password, name = "Test User") {
  return fetch(`${BASE_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
}

function login(email, password) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

describe("Signup → confirmation → login", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  it("lets a new user sign up, confirm their email, and log in", async () => {
    const email = "golden-path@example.com";
    const password = "correct horse battery staple";
    const name = "Ada Lovelace";

    const signupRes = await signup(email, password, name);
    const signupBody = await signupRes.json();

    expect(signupRes.status).toBe(201);
    expect(signupBody.name).toBe(name);
    expect(signupBody.email).toBe(email);
    expect(typeof signupBody.id).toBe("string");

    const confirmationEmail = await waitForEmail(email);
    const token = extractConfirmToken(confirmationEmail);

    const confirmRes = await fetch(
      `${BASE_URL}/api/auth/confirm?token=${encodeURIComponent(token)}`
    );
    const confirmBody = await confirmRes.json();

    expect(confirmRes.status).toBe(200);
    expect(confirmBody.status).toBe("confirmed");

    const loginRes = await login(email, password);
    expect(loginRes.status).toBe(200);
    const sessionCookie = extractSessionCookie(loginRes);

    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { cookie: sessionCookie },
    });
    const meBody = await meRes.json();

    expect(meRes.status).toBe(200);
    expect(meBody.name).toBe(name);
    expect(meBody.email).toBe(email);
  });

  it("rejects signup missing the name", async () => {
    const res = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "no-name@example.com",
        password: "correct horse battery staple",
      }),
    });
    expect(res.status).toBe(422);
  });

  it("rejects signup with an email that's already registered", async () => {
    const email = "duplicate@example.com";
    const password = "correct horse battery staple";

    expect((await signup(email, password)).status).toBe(201);
    expect((await signup(email, password)).status).toBe(409);
  });

  it("rejects login before the account is confirmed", async () => {
    const email = "unconfirmed@example.com";
    const password = "correct horse battery staple";

    await signup(email, password);

    const loginRes = await login(email, password);
    expect(loginRes.status).toBe(403);
  });

  it("rejects login with the wrong password", async () => {
    const email = "wrong-password@example.com";
    await createUser({ email, password: "the-real-password", confirmed: true });

    const loginRes = await login(email, "not-the-real-password");
    expect(loginRes.status).toBe(401);
  });

  it("tells the client to drop the session cookie on logout", async () => {
    const email = "logout@example.com";
    const password = "correct horse battery staple";
    await createUser({ email, password, confirmed: true });

    const loginRes = await login(email, password);
    const sessionCookie = extractSessionCookie(loginRes);

    // The session is a stateless signed cookie (no server-side session
    // store — see ROADMAP.md), so logout can only instruct the browser to
    // drop it (Max-Age=0); it can't revoke a copy of the token used
    // directly against the API. Assert on that contract, not on the
    // unrealistic "replaying the old cookie now fails".
    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: "POST",
      headers: { cookie: sessionCookie },
    });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toMatch(/session=;.*Max-Age=0/);
  });
});
