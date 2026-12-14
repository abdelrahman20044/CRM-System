const { connectTestDB, disconnectTestDB } = require("../setup");
const { seed, guard } = require("../../scripts/seed");
const Deal = require("../../src/models/Deal");
const User = require("../../src/models/User");
const Company = require("../../src/models/Company");
const History = require("../../src/models/DealStageHistory");
beforeAll(connectTestDB);
afterAll(disconnectTestDB);
test("demo guard rejects production and unrelated databases", () => {
  const env = {
    NODE_ENV: "development",
    DATABASE: "mongodb://localhost/crm-demo",
    SEED_PASSWORD: "demo-fixture-only",
  };
  expect(() => guard(env)).not.toThrow();
  for (const bad of [
    { NODE_ENV: "production" },
    { DATABASE: "mongodb://localhost/crm" },
    { DATABASE: "mongodb://remote/crm-demo" },
    { SEED_PASSWORD: "" },
  ])
    expect(() => guard({ ...env, ...bad })).toThrow();
});
test("a collision rolls back, repeat run preserves other data and history", async () => {
  const existing = await Company.create({
    name: "Untouched",
    email: "team2@example.test",
    address: "Demo",
    phone: "000",
  });
  await expect(seed("test-fixture")).rejects.toMatchObject({ code: 11000 });
  expect(await Deal.countDocuments()).toBe(0);
  existing.email = "independent@example.test";
  await existing.save();
  expect(await seed("test-fixture")).toBe(true);
  expect(await seed("test-fixture")).toBe(false);
  expect(await User.countDocuments()).toBe(8);
  expect(await Company.countDocuments()).toBe(3);
  expect(await Deal.countDocuments()).toBe(10);
  expect(await History.countDocuments()).toBe(18);
  for (const d of await Deal.find()) {
    const latest = await History.findOne({
      deal: d._id,
      company: d.company,
      sequence: d.stageSequence,
    });
    expect(latest.stage).toBe(d.stage);
    if (d.closedAt) expect(latest.occurredAt).toEqual(d.closedAt);
  }
});
