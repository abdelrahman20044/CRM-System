const mongoose = require("mongoose");
const request = require("supertest");
require("../setup");
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const app = require("../../src/app");
const User = require("../../src/models/User");
const Company = require("../../src/models/Company");
const uri = process.env.STANDALONE_TEST_DATABASE;
const standalone = uri ? describe : describe.skip;
standalone("real standalone MongoDB compatibility", () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/crm-standalone-test(?:\?|$)/.test(uri)) {
      throw new Error(
        "STANDALONE_TEST_DATABASE must target a local disposable crm-standalone-test database",
      );
    }
    await mongoose.connect(uri);
    expect((await mongoose.connection.db.admin().command({ hello: 1 })).setName).toBeUndefined();
    await Promise.all([User.init(), Company.init()]);
    await User.deleteMany({});
    await Company.deleteMany({});
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
      await mongoose.disconnect();
    }
  });
  test("registration returns a safe 503 and leaves no company or owner", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Standalone",
        email: "standalone@example.com",
        password: "password123",
        passwordConfirm: "password123",
        companyName: "Standalone",
        companyEmail: "standalone-co@example.com",
        companyAddress: "Test",
        companyPhone: "123",
      });
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("Registration requires a MongoDB replica set");
    expect(res.body.stack).toBeUndefined();
    expect(await Company.countDocuments()).toBe(0);
    expect(await User.countDocuments()).toBe(0);
  });
  test("existing-user login and authenticated reads still work on standalone MongoDB", async () => {
    const company = await Company.create({
      name: "Existing",
      email: "existing-co@example.com",
      address: "Test",
      phone: "123",
    });
    await User.create({
      name: "Existing",
      email: "existing@example.com",
      company: company._id,
      password: "password123",
      passwordConfirm: "password123",
    });
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "existing@example.com", password: "password123" });
    expect(login.status).toBe(200);
    expect(
      (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${login.body.token}`))
        .status,
    ).toBe(200);
  });
});
