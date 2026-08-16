const { BASE_URL } = require("../config");
const { resetDb, createUser, closeDb } = require("../helpers/db");
const { waitForEmail, clearInbox, extractOtpCode } = require("../helpers/mail");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";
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

// `users.email` is a plain `text` column under a case-sensitive btree unique
// index, so without normalization on write "Test@email.com" and
// "test@email.com" are two separate accounts for what is, in practice, one
// mailbox (the domain is case-insensitive per RFC 5321, and every relevant
// provider treats the local part that way too). The lookups are exact
// matches, so a user who registers in one casing and later types another is
// locked out with a 401 that looks like a wrong password. These tests pin the
// contract: the address is trimmed and lowercased before it reaches the
// database, and every lookup resolves through the same normalization.
describe("Email normalization (trim + lowercase)", () => {
  const canonical = "normalize@example.com";

  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  describe("signup", () => {
    it("stores a mixed-case address lowercased", async () => {
      const res = await signup("Normalize@Example.COM");
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.email).toBe(canonical);
    });

    it("strips surrounding whitespace from the address", async () => {
      const res = await signup("  normalize@example.com  ");
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.email).toBe(canonical);
    });

    // Jest's default 5s test timeout is exactly waitForEmail's own polling
    // window, so when no email arrives Jest kills the test first and hides
    // the helper's "No email arrived for ..." error behind a generic timeout.
    // Give the helper room to lose and report it itself.
    it(
      "sends the confirmation email to the normalized address",
      async () => {
        await signup("  Normalize@Example.COM  ");

        const email = await waitForEmail(canonical);

        expect(email.to[0].address).toBe(canonical);
      },
      EMAIL_TEST_TIMEOUT_MS
    );

    it("rejects a case variant of an address that's already registered", async () => {
      expect((await signup(canonical)).status).toBe(201);
      expect((await signup("NORMALIZE@EXAMPLE.COM")).status).toBe(409);
    });

    it("rejects a whitespace-padded variant of an address that's already registered", async () => {
      expect((await signup(canonical)).status).toBe(201);
      expect((await signup("  normalize@example.com  ")).status).toBe(409);
    });
  });

  describe("login", () => {
    beforeEach(async () => {
      await createUser({
        email: canonical,
        password: PASSWORD,
        confirmed: true,
      });
    });

    it("resolves an account typed in a different case", async () => {
      const res = await login("Normalize@Example.COM");

      expect(res.status).toBe(200);
      expect(extractSessionCookie(res)).toMatch(/^session=/);
    });

    it("resolves an account typed with surrounding whitespace", async () => {
      const res = await login("  normalize@example.com  ");

      expect(res.status).toBe(200);
      expect(extractSessionCookie(res)).toMatch(/^session=/);
    });
  });

  describe("otp login", () => {
    it(
      "delivers and verifies a code for an address typed in a different case",
      async () => {
        await createUser({
          email: canonical,
          password: PASSWORD,
          confirmed: true,
        });

        // A silent no-op is indistinguishable from a delivered code at the
        // HTTP layer — /api/auth/otp/request always answers 200 so it can't
        // leak which addresses are registered. Assert on the mailbox instead.
        await requestOtp("  Normalize@Example.COM  ");
        const code = extractOtpCode(await waitForEmail(canonical));

        const res = await verifyOtp("NORMALIZE@EXAMPLE.COM", code);
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.email).toBe(canonical);
      },
      EMAIL_TEST_TIMEOUT_MS
    );
  });
});
