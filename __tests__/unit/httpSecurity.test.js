process.env.NODE_ENV = "test";
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const request = require("supertest");
const connectDB = require("../../src/config/db");
const app = require("../../src/app");

afterEach(() => {
  jest.clearAllMocks();
  delete process.env.CORS_ORIGINS;
  delete process.env.FRONTEND_URL;
});
test("allows the local browser client", async () => {
  const origin = "http://localhost:5173";
  const res = await request(app).get("/health").set("Origin", origin);
  expect(res.status).toBe(200);
  expect(res.headers["access-control-allow-origin"]).toBe(origin);
  expect(res.headers["access-control-allow-credentials"]).toBe("true");
});
test("allows explicitly configured browser origins", async () => {
  process.env.CORS_ORIGINS = "https://preview.example.com, https://team.example.com";
  process.env.FRONTEND_URL = "https://frontend.example.com";
  for (const origin of [
    "https://preview.example.com",
    "https://team.example.com",
    process.env.FRONTEND_URL,
  ]) {
    expect(
      (await request(app).get("/health").set("Origin", origin)).headers[
        "access-control-allow-origin"
      ],
    ).toBe(origin);
  }
});
test.each(["https://unlisted.example.com", "https://team.example.com.other.test", "null"])(
  "rejects untrusted %s for requests and preflights",
  async (origin) => {
    process.env.CORS_ORIGINS = "https://team.example.com";
    for (const method of ["get", "options"]) {
      const res = await request(app)
        [method]("/health")
        .set("Origin", origin)
        .set("Access-Control-Request-Method", "PATCH");
      expect(res.status).toBe(403);
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      expect(res.body.stack).toBeUndefined();
    }
    expect(connectDB).not.toHaveBeenCalled();
  },
);
test("trusted preflight succeeds without database access", async () => {
  const res = await request(app)
    .options("/api/v1/contacts")
    .set("Origin", "http://localhost:5173")
    .set("Access-Control-Request-Method", "PATCH");
  expect(res.status).toBe(204);
  expect(connectDB).not.toHaveBeenCalled();
});
test("database rejection reaches error handler without hanging or leaking details", async () => {
  const logged = jest.spyOn(console, "error").mockImplementation(() => {});
  connectDB.mockRejectedValueOnce(new Error("private database credentials"));
  const res = await request(app).get("/health");
  expect(res.status).toBe(500);
  expect(JSON.stringify(res.body)).not.toContain("private");
  expect(res.body.stack).toBeUndefined();
  expect(logged).toHaveBeenCalledWith("Unhandled request error", "Error");
  logged.mockRestore();
});
test("malformed JSON returns a safe 400", async () => {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .set("Content-Type", "application/json")
    .send('{"password":');
  expect(res.status).toBe(400);
  expect(res.body.message).toBe("Invalid JSON body");
  expect(res.body.stack).toBeUndefined();
});

test("importing the package exports the Express app without binding a socket", () => {
  expect(require("../../server")).toBe(app);
});
