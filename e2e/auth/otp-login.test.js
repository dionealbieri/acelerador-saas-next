const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  findUserByEmail,
  closeDb,
} = require("../helpers/db");
const { waitForEmail, clearInbox, extractOtpCode } = require("../helpers/mail");
const { extractSessionCookie } = require("../helpers/cookies");
const { authConfig } = require("../../src/config/auth.js");

// Um código garantidamente diferente do correto, para o teste não passar por
// acidente quando o gerador sortear justamente o palpite usado aqui.
function wrongCode(realCode) {
  const first = realCode[0] === "0" ? "1" : "0";
  return first + realCode.slice(1);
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

describe("OTP magic-code login", () => {
  beforeEach(async () => {
    await resetDb();
    await clearInbox();
  });

  afterAll(closeDb);

  it("logs a confirmed user in with a 6-digit code sent by email", async () => {
    const email = "otp-login@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    expect((await requestOtp(email)).status).toBe(200);

    const otpEmail = await waitForEmail(email);
    const code = extractOtpCode(otpEmail);

    const verifyRes = await verifyOtp(email, code);
    expect(verifyRes.status).toBe(200);
    const sessionCookie = extractSessionCookie(verifyRes);

    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { cookie: sessionCookie },
    });
    const meBody = await meRes.json();

    expect(meRes.status).toBe(200);
    expect(meBody.email).toBe(email);

    expect((await findUserByEmail(email)).lastLoginAt).toBeInstanceOf(Date);
  });

  it("rejects an incorrect code", async () => {
    const email = "otp-wrong-code@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    await requestOtp(email);
    await waitForEmail(email);

    const verifyRes = await verifyOtp(email, "000000");
    expect(verifyRes.status).toBe(401);
  });

  it("rejects a code that has already been used", async () => {
    const email = "otp-reused-code@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    await requestOtp(email);
    const code = extractOtpCode(await waitForEmail(email));

    expect((await verifyOtp(email, code)).status).toBe(200);
    expect((await verifyOtp(email, code)).status).toBe(401);
  });

  it("burns the code after too many wrong attempts, even for the right one", async () => {
    const email = "otp-attempts@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    await requestOtp(email);
    const code = extractOtpCode(await waitForEmail(email));
    const guess = wrongCode(code);

    for (let attempt = 0; attempt < authConfig.otpMaxAttempts; attempt += 1) {
      expect((await verifyOtp(email, guess)).status).toBe(401);
    }

    // O ponto do contador: acertar depois do limite não vale mais. Se o
    // código continuasse aceito, contar tentativas não teria fechado nada.
    expect((await verifyOtp(email, code)).status).toBe(401);
  });

  it("lets a burned-out user back in with a freshly requested code", async () => {
    const email = "otp-attempts-recovery@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    await requestOtp(email);
    const firstCode = extractOtpCode(await waitForEmail(email));

    for (let attempt = 0; attempt < authConfig.otpMaxAttempts; attempt += 1) {
      await verifyOtp(email, wrongCode(firstCode));
    }

    // A saída de quem errou demais é pedir outro código — e o contador
    // recomeça com ele, senão a defesa vira um bloqueio permanente da conta.
    await clearInbox();
    await requestOtp(email);
    const secondCode = extractOtpCode(await waitForEmail(email));

    expect((await verifyOtp(email, wrongCode(secondCode))).status).toBe(401);
    expect((await verifyOtp(email, secondCode)).status).toBe(200);
  });

  it("invalidates the previous code when a new one is requested", async () => {
    const email = "otp-replaces-pending@example.com";
    await createUser({
      email,
      password: "irrelevant-for-this-flow",
      confirmed: true,
    });

    await requestOtp(email);
    const firstCode = extractOtpCode(await waitForEmail(email));

    await clearInbox();
    await requestOtp(email);
    const secondCode = extractOtpCode(await waitForEmail(email));

    // Um código vivo por conta, mesma regra do reenvio de confirmação e do
    // reconvite. É também o que permite ao `verify` saber a qual linha a
    // tentativa errada pertence.
    expect((await verifyOtp(email, firstCode)).status).toBe(401);
    expect((await verifyOtp(email, secondCode)).status).toBe(200);
  });
});
