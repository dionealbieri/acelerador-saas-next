const { BASE_URL } = require("../config");
const { resetDb, createUser, closeDb } = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct horse battery staple";

async function loginAs(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function admin(cookie = "") {
  return fetch(`${BASE_URL}/admin`, { headers: { cookie } });
}

// `/admin` answers 404, never a /login redirect or a 403, to anyone who
// isn't platform staff — logged in or not. A redirect would already confirm
// the area exists (see requireStaff in src/lib/auth-guard.js and ROADMAP.md
// "Admin / backoffice de plataforma").
describe("Admin area access", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("hides the area from an anonymous visitor", async () => {
    const res = await admin();
    expect(res.status).toBe(404);
  });

  it("hides the area from a regular, authenticated user", async () => {
    const email = "regular@example.com";
    await createUser({ email, password: PASSWORD });
    const cookie = await loginAs(email);

    const res = await admin(cookie);

    expect(res.status).toBe(404);
  });

  it("lets platform staff in", async () => {
    const email = "staff@example.com";
    await createUser({ email, password: PASSWORD, platformRole: "admin" });
    const cookie = await loginAs(email);

    const res = await admin(cookie);

    expect(res.status).toBe(200);
  });
});
