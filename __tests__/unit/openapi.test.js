const spec = require("../../openapi.json");
const { protect } = require("../../src/middlewares/auth");
const request = require("supertest");
process.env.NODE_ENV = "test";
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const app = require("../../src/app");
test("all declared routes and auth requirements match Express", async () => {
  const routes = ["get /", "get /health"];
  for (const name of ["auth", "user", "contact", "deal", "task", "activity", "dashboard"]) {
    const router = require("../../src/routes/" + name + "Routes");
    const base =
      "/api/v1/" +
      ({ activity: "activities", auth: "auth", dashboard: "dashboard" }[name] || name + "s");
    let guarded = false;
    for (const layer of router.stack) {
      if (layer.handle === protect) guarded = true;
      if (!layer.route) continue;
      const path = base + layer.route.path.replace(/^\/$/, "").replace(/:(\w+)/g, "{$1}");
      for (const method of Object.keys(layer.route.methods)) {
        routes.push(method + " " + path);
        const op = spec.paths[path][method];
        const secure = guarded || layer.route.stack.some((item) => item.handle === protect);
        expect((op.security ?? spec.security).length > 0).toBe(secure);
        if (secure)
          await request(app)[method](path.replace("{id}", "0123456789abcdef01234567")).expect(401);
      }
    }
  }
  expect(routes.sort()).toEqual(
    Object.entries(spec.paths)
      .flatMap(([p, ops]) => Object.keys(ops).map((m) => m + " " + p))
      .sort(),
  );
});
test("mutation fields match the validation schemas", () => {
  for (const model of ["Contact", "Task", "User", "Activity", "Deal"]) {
    const validators = require("../../src/validators/" + model.toLowerCase() + "Validator");
    for (const [prefix, key] of [
      ["New", "create"],
      ["Edit", "update"],
    ]) {
      const schema = validators[key + model + "Schema"];
      const doc = spec.components.schemas[prefix + model];
      expect(Object.keys(doc.properties).sort()).toEqual(Object.keys(schema.shape).sort());
      expect((doc.required || []).sort()).toEqual(
        Object.keys(schema.shape)
          .filter((k) => !schema.shape[k].safeParse(undefined).success)
          .sort(),
      );
    }
  }
});
