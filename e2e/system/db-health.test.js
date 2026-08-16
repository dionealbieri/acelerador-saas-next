const { BASE_URL } = require("../config");

describe("GET /api/db-health", () => {
  it("reports that the database is reachable", async () => {
    const res = await fetch(`${BASE_URL}/api/db-health`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(typeof body.latencyMs).toBe("number");
  });
});
