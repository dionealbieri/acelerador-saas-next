const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  createVerificationToken,
  closeDb,
} = require("../helpers/db");
const {
  waitForEmail,
  clearInbox,
  extractConfirmToken,
} = require("../helpers/mail");

// The routes that answer generically (200 whether or not the account exists)
// are the ones that must NOT send an email in the negative cases — the only
// observable difference is the inbox, so the assertion is "nothing arrives
// within this window".
const NO_EMAIL_WINDOW_MS = 1_500;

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

function resendConfirmation(email) {
  return fetch(`${BASE_URL}/api/auth/confirm/resend`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

function confirm(token) {
  return fetch(
    `${BASE_URL}/api/auth/confirm?token=${encodeURIComponent(token)}`
  );
}

describe("Confirmation resend", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  // The dead end this whole flow exists to fix (ROADMAP.md, Fase 4.5): with
  // the confirmation token expired, `login` answers 403, `otp/request`
  // silently ignores the account and a second signup hits the 409 of the
  // unique on `users.email`. Without a resend there is no way back in.
  it("lets an unconfirmed account with an expired token get a new email and confirm", async () => {
    const email = "resend-expired@example.com";
    const password = "correct horse battery staple";

    const user = await createUser({ email, password, confirmed: false });
    await createVerificationToken({
      userId: user.id,
      purpose: "email_confirmation",
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await resendConfirmation(email);
    expect(res.status).toBe(200);

    const token = extractConfirmToken(await waitForEmail(email));
    const confirmRes = await confirm(token);
    expect(confirmRes.status).toBe(200);
    expect((await confirmRes.json()).status).toBe("confirmed");

    expect((await login(email, password)).status).toBe(200);
  });

  it("works right after signup, when the first token is still valid", async () => {
    const email = "resend-after-signup@example.com";
    const password = "correct horse battery staple";

    await signup(email, password);
    await waitForEmail(email);
    await clearInbox();

    expect((await resendConfirmation(email)).status).toBe(200);

    const token = extractConfirmToken(await waitForEmail(email));
    expect((await confirm(token)).status).toBe(200);
    expect((await login(email, password)).status).toBe(200);
  });

  // Same rule as the organization re-invite (Fase 4): a resend replaces the
  // pending token instead of stacking another one, so the number of live
  // links to an account is always one.
  it("invalidates the previous confirmation token", async () => {
    const email = "resend-replaces@example.com";
    const password = "correct horse battery staple";

    await signup(email, password);
    const firstToken = extractConfirmToken(await waitForEmail(email));
    await clearInbox();

    await resendConfirmation(email);
    const secondToken = extractConfirmToken(await waitForEmail(email));
    expect(secondToken).not.toBe(firstToken);

    expect((await confirm(firstToken)).status).toBe(400);
    expect((await confirm(secondToken)).status).toBe(200);
  });

  // Generic 200 like `otp/request`, so the endpoint can't be used to find out
  // which addresses are registered — the inbox is what tells the two cases
  // apart, and it has to stay empty.
  it("answers 200 without sending anything for an unknown email", async () => {
    const email = "resend-unknown@example.com";

    expect((await resendConfirmation(email)).status).toBe(200);
    await expect(waitForEmail(email, NO_EMAIL_WINDOW_MS)).rejects.toThrow();
  });

  it("answers 200 without sending anything for an already confirmed account", async () => {
    const email = "resend-confirmed@example.com";
    await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: true,
    });

    expect((await resendConfirmation(email)).status).toBe(200);
    await expect(waitForEmail(email, NO_EMAIL_WINDOW_MS)).rejects.toThrow();
  });

  it("resolves the account regardless of the casing typed", async () => {
    const email = "resend-casing@example.com";
    await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: false,
    });

    expect(
      (await resendConfirmation("  Resend-Casing@Example.COM ")).status
    ).toBe(200);

    const token = extractConfirmToken(await waitForEmail(email));
    expect((await confirm(token)).status).toBe(200);
  });

  it("rejects a request without an email", async () => {
    const res = await fetch(`${BASE_URL}/api/auth/confirm/resend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(422);
  });

  it("rejects a GET", async () => {
    const res = await fetch(`${BASE_URL}/api/auth/confirm/resend`);
    expect(res.status).toBe(405);
  });
});
