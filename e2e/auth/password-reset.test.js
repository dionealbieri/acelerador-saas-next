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
  extractTokenFromLink,
} = require("../helpers/mail");

const NO_EMAIL_WINDOW_MS = 1_500;

function login(email, password) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

function forgotPassword(email) {
  return fetch(`${BASE_URL}/api/auth/password/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

function resetPassword(body) {
  return fetch(`${BASE_URL}/api/auth/password/reset`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Password reset", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  it("takes a user from the emailed link to logging in with the new password", async () => {
    const email = "reset-golden@example.com";
    const oldPassword = "correct horse battery staple";
    const newPassword = "a whole different passphrase";

    await createUser({ email, password: oldPassword, confirmed: true });

    expect((await forgotPassword(email)).status).toBe(200);

    const token = extractTokenFromLink(await waitForEmail(email));
    const resetRes = await resetPassword({ token, password: newPassword });
    expect(resetRes.status).toBe(200);
    expect((await resetRes.json()).status).toBe("reset");

    expect((await login(email, newPassword)).status).toBe(200);
    expect((await login(email, oldPassword)).status).toBe(401);
  });

  // Same single-use mechanics as the confirmation token: consumed on the
  // first successful reset, worthless afterwards.
  it("rejects a token that has already been used", async () => {
    const email = "reset-reuse@example.com";
    await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: true,
    });

    await forgotPassword(email);
    const token = extractTokenFromLink(await waitForEmail(email));

    expect(
      (await resetPassword({ token, password: "first-new-one" })).status
    ).toBe(200);
    expect(
      (await resetPassword({ token, password: "second-new-one" })).status
    ).toBe(400);
    expect((await login(email, "second-new-one")).status).toBe(401);
  });

  it("rejects an expired token with 410", async () => {
    const email = "reset-expired@example.com";
    const user = await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: true,
    });

    const { token } = await createVerificationToken({
      userId: user.id,
      purpose: "password_reset",
      expiresAt: new Date(Date.now() - 1000),
    });

    expect((await resetPassword({ token, password: "too-late" })).status).toBe(
      410
    );
    expect((await login(email, "too-late")).status).toBe(401);
  });

  it("rejects a token that was never issued", async () => {
    expect(
      (await resetPassword({ token: "not-a-real-token", password: "whatever" }))
        .status
    ).toBe(400);
  });

  // A confirmation token is not a reset token: the purpose is part of the
  // lookup, otherwise one emailed link would work on the other's route.
  it("rejects a confirmation token used on the reset route", async () => {
    const email = "reset-wrong-purpose@example.com";
    const user = await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: false,
    });

    const { token } = await createVerificationToken({
      userId: user.id,
      purpose: "email_confirmation",
    });

    expect(
      (await resetPassword({ token, password: "should-not-work" })).status
    ).toBe(400);
  });

  it("answers 200 without sending anything for an unknown email", async () => {
    const email = "reset-unknown@example.com";

    expect((await forgotPassword(email)).status).toBe(200);
    await expect(waitForEmail(email, NO_EMAIL_WINDOW_MS)).rejects.toThrow();
  });

  // An unconfirmed account has its own way back in (`confirm/resend`), and
  // letting a reset link land there would make the reset flow a second,
  // quieter path to confirming an address.
  it("answers 200 without sending anything for an unconfirmed account", async () => {
    const email = "reset-unconfirmed@example.com";
    await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: false,
    });

    expect((await forgotPassword(email)).status).toBe(200);
    await expect(waitForEmail(email, NO_EMAIL_WINDOW_MS)).rejects.toThrow();
  });

  it("resolves the account regardless of the casing typed", async () => {
    const email = "reset-casing@example.com";
    await createUser({
      email,
      password: "correct horse battery staple",
      confirmed: true,
    });

    expect((await forgotPassword(" Reset-Casing@Example.COM ")).status).toBe(
      200
    );
    await waitForEmail(email);
  });

  it("rejects requests missing their required fields", async () => {
    const forgotRes = await fetch(`${BASE_URL}/api/auth/password/forgot`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(forgotRes.status).toBe(422);

    expect((await resetPassword({ token: "only-a-token" })).status).toBe(422);
    expect((await resetPassword({ password: "only-a-password" })).status).toBe(
      422
    );
  });

  it("rejects a GET on both routes", async () => {
    expect((await fetch(`${BASE_URL}/api/auth/password/forgot`)).status).toBe(
      405
    );
    expect((await fetch(`${BASE_URL}/api/auth/password/reset`)).status).toBe(
      405
    );
  });
});
