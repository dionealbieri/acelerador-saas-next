const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  findUserByEmail,
  closeDb,
} = require("../helpers/db");

const PASSWORD = "correct horse battery staple";

function login(email, password = PASSWORD) {
  return fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

describe("POST /api/auth/login", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("stamps last_login_at on a successful login, leaving it null before", async () => {
    const email = "last-login@example.com";
    await createUser({ email, password: PASSWORD });

    expect((await findUserByEmail(email)).lastLoginAt).toBeNull();

    expect((await login(email)).status).toBe(200);
    const first = await findUserByEmail(email);
    expect(first.lastLoginAt).toBeInstanceOf(Date);

    expect((await login(email)).status).toBe(200);
    const second = await findUserByEmail(email);
    expect(second.lastLoginAt.getTime()).toBeGreaterThanOrEqual(
      first.lastLoginAt.getTime()
    );
  });

  // A rejected attempt proved nothing about who's actually signing in, so it
  // shouldn't read as one on the admin users listing.
  it("leaves last_login_at untouched on a failed login attempt", async () => {
    const email = "wrong-password@example.com";
    await createUser({ email, password: PASSWORD });

    expect((await login(email, "not the password")).status).toBe(401);
    expect((await findUserByEmail(email)).lastLoginAt).toBeNull();
  });
});
