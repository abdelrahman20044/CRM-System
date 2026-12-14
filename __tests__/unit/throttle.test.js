process.env.NODE_ENV = "production";
process.env.TRUST_PROXY_HOPS = "1";
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const app = require("../../src/app");
const request = require("supertest");
test.each([
  ["register", 5],
  ["login", 20],
  ["forgotPassword", 10],
])("limits %s by the configured proxy hop count", async (path, count) => {
  const attempt = (ip) =>
    request(app)
      .post("/api/v1/auth/" + path)
      .set("X-Forwarded-For", ip)
      .send({});
  // Invalid requests consume the same budget without touching account data.
  for (let i = 0; i < count; i++) await attempt("192.0.2.1").expect(400);
  const denied = await attempt("192.0.2.1").expect(429);
  expect(denied.body.status).toBe("fail");
  await attempt("192.0.2.2").expect(400);
});
