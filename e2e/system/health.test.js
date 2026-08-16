const { BASE_URL } = require("../config");
const packageJson = require("../../package.json");

describe("GET /api/health", () => {
  it("reports that the system is up", async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(body.status).toBe("ok");
    expect(body.version).toBe(packageJson.version);
    expect(typeof body.timestamp).toBe("string");
  });
});
