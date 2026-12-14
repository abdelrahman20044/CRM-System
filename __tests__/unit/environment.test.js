const environment = require("../../src/config/environment");
const valid = {
  DATABASE: "mongodb://localhost/test",
  JWT_SECRET: "a".repeat(40),
  EXPIRES_IN: "1h",
  JWT_COOKIE_EXPIRES_IN: "2",
};
test("safe defaults", () =>
  expect(environment(valid)).toMatchObject({ PORT: 3000, TRUST_PROXY_HOPS: 0 }));
test.each([
  { JWT_SECRET: "short" },
  { EMAIL_USERNAME: "partial" },
  { EXPIRES_IN: "1" },
  { DATABASE: "mongodb://host" },
  { DATABASE: "mongodb://user:<db_password>@example/db" },
  { TRUST_PROXY_HOPS: "true" },
  { CORS_ORIGINS: "*" },
])("rejects incomplete settings %j", (bad) =>
  expect(() => environment({ ...valid, ...bad })).toThrow("Invalid settings"),
);
