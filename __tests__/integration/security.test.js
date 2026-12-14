const request = require("supertest");
const jwt = require("jsonwebtoken");
const { connectTestDB, disconnectTestDB } = require("../setup");
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const app = require("../../src/app");
const User = require("../../src/models/User");
const Company = require("../../src/models/Company");
const Contact = require("../../src/models/Contact");
const Deal = require("../../src/models/Deal");
const Task = require("../../src/models/Task");
const Activity = require("../../src/models/Activity");
const auth = (user) =>
  user.sessionToken || `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}`;
const data = (n) => ({
  name: `Owner ${n}`,
  email: `owner${n}@example.com`,
  password: "password123",
  passwordConfirm: "password123",
  companyName: `Company ${n}`,
  companyAddress: "Cairo",
  companyPhone: "123",
  companyEmail: `company${n}@example.com`,
});
let owner, other, admin, rep, rep2, contact, deal, task, activity;
beforeAll(async () => {
  await connectTestDB();
  for (const model of [User, Company, Contact, Deal, Task, Activity]) await model.deleteMany({});
  owner = (await request(app).post("/api/v1/auth/register").send(data(1))).body.data.user;
  other = (await request(app).post("/api/v1/auth/register").send(data(2))).body.data.user;
  const member = (role, n) =>
    User.create({
      name: role,
      email: `${role}${n}@example.com`,
      password: "password123",
      passwordConfirm: "password123",
      company: owner.company,
      role,
    });
  admin = await member("admin", 1);
  rep = await member("sales_rep", 1);
  rep2 = await member("sales_rep", 2);
  contact = await Contact.create({
    name: "Foreign",
    company: other.company,
    assignedTo: other._id,
  });
  deal = await Deal.create({
    title: "Foreign",
    company: other.company,
    assignedTo: other._id,
    contact: contact._id,
    stage: "won",
    value: 900,
  });
  task = await Task.create({
    title: "Foreign",
    company: other.company,
    assignedTo: other._id,
    createdBy: other._id,
  });
  activity = await Activity.create({
    title: "Foreign",
    type: "note",
    company: other.company,
    performedBy: other._id,
  });
});
afterAll(disconnectTestDB);

test("duplicate user rolls back a company with a distinct email", async () => {
  const before = await Company.countDocuments();
  const res = await request(app)
    .post("/api/v1/auth/register")
    .send({ ...data(3), email: owner.email });
  expect(res.status).toBe(400);
  expect(await Company.countDocuments()).toBe(before);
  expect(await Company.exists({ email: data(3).companyEmail })).toBeNull();
});

test("concurrent registrations commit exactly one company and owner", async () => {
  const results = await Promise.all(
    [4, 5].map((n) =>
      request(app)
        .post("/api/v1/auth/register")
        .send({ ...data(n), email: "race@example.com" }),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
  expect(
    await Company.countDocuments({ email: { $in: [data(4).companyEmail, data(5).companyEmail] } }),
  ).toBe(1);
  expect(await User.countDocuments({ email: "race@example.com" })).toBe(1);
});

test.each([
  "password",
  "+password",
  "name,+password,passwordResetToken",
  "passwordResetExpires",
  "name,$password",
])("projection %s cannot expose credentials", async (fields) => {
  const res = await request(app)
    .get("/api/v1/users")
    .query({ fields })
    .set("Authorization", auth(owner));
  expect(res.status).toBe(400);
  expect(res.body.data).toBeUndefined();
  const safe = await request(app)
    .get("/api/v1/users")
    .set("Authorization", auth(owner))
    .expect(200);
  for (const user of safe.body.data.users) {
    for (const key of ["password", "passwordResetToken", "passwordResetExpires", "passwordConfirm"])
      expect(user[key]).toBeUndefined();
  }
});

test("admins cannot edit/demote the owner or another admin", async () => {
  for (const [target, body] of [
    [owner, { name: "Hijacked" }],
    [owner, { role: "sales_rep" }],
    [admin, { name: "Changed" }],
    [rep, { role: "admin" }],
  ]) {
    expect(
      (
        await request(app)
          .patch(`/api/v1/users/${target._id}`)
          .set("Authorization", auth(admin))
          .send(body)
      ).status,
    ).toBe(403);
  }
  expect(
    (
      await request(app)
        .patch(`/api/v1/users/${owner._id}`)
        .set("Authorization", auth(owner))
        .send({ role: "admin" })
    ).status,
  ).toBe(403);
});

test("deactivated users lose access and can be listed and reactivated", async () => {
  expect(
    (await request(app).delete(`/api/v1/users/${rep2._id}`).set("Authorization", auth(owner)))
      .status,
  ).toBe(204);
  expect((await request(app).get("/api/v1/auth/me").set("Authorization", auth(rep2))).status).toBe(
    401,
  );
  expect(
    (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: rep2.email, password: "password123" })
    ).status,
  ).toBe(401);
  const users = (await request(app).get("/api/v1/users").set("Authorization", auth(owner))).body
    .data.users;
  expect(users.find((u) => u._id === String(rep2._id)).isActive).toBe(false);
  expect(
    (
      await request(app)
        .patch(`/api/v1/users/${rep2._id}/activate`)
        .set("Authorization", auth(owner))
    ).status,
  ).toBe(200);
  expect((await request(app).get("/api/v1/auth/me").set("Authorization", auth(rep2))).status).toBe(
    401,
  );
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: rep2.email, password: "password123" })
    .expect(200);
  rep2.sessionToken = "Bearer " + login.body.token;
  await request(app).get("/api/v1/auth/me").set("Authorization", auth(rep2)).expect(200);
});

test.each(["contacts", "deals", "tasks", "activities", "users"])(
  "%s isolates tenants for reads, writes and query overrides",
  async (resource) => {
    const record = {
      contacts: contact,
      deals: deal,
      tasks: task,
      activities: activity,
      users: other,
    }[resource];
    const path = `/api/v1/${resource}`;
    for (const method of ["get", "patch", "delete"]) {
      const req = request(app)[method](`${path}/${record._id}`).set("Authorization", auth(owner));
      const res =
        method === "patch"
          ? await req.send(
              ["contacts", "users"].includes(resource) ? { name: "Changed" } : { title: "Changed" },
            )
          : await req;
      expect(res.status).toBe(404);
    }
    const res = await request(app)
      .get(path)
      .query({
        company: String(other.company),
        assignedTo: String(other._id),
        performedBy: String(other._id),
      })
      .set("Authorization", auth(owner));
    expect(res.status).toBe(400);
    expect(res.body.data).toBeUndefined();
    const safe = await request(app).get(path).set("Authorization", auth(owner)).expect(200);
    expect(safe.body.data[resource].some((r) => r._id === String(record._id))).toBe(false);
  },
);

test("foreign assignments and related records are rejected", async () => {
  for (const resource of ["contacts", "deals", "tasks"]) {
    const record = { contacts: contact, deals: deal, tasks: task }[resource];
    expect(
      (
        await request(app)
          .patch(`/api/v1/${resource}/${record._id}/assign`)
          .set("Authorization", auth(owner))
          .send({ assignedTo: other._id })
      ).status,
    ).toBe(404);
  }
  expect(
    (
      await request(app)
        .post("/api/v1/deals")
        .set("Authorization", auth(owner))
        .send({ title: "Foreign link", contact: contact._id })
    ).status,
  ).toBe(400);
  for (const resource of ["tasks", "activities"]) {
    expect(
      (
        await request(app).post(`/api/v1/${resource}`).set("Authorization", auth(owner)).send({
          title: "Foreign link",
          type: "note",
          relatedTo: "Contact",
          relatedId: contact._id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/v1/${resource}`)
          .set("Authorization", auth(owner))
          .send({ title: "Incomplete link", type: "note", relatedTo: "Contact" })
      ).status,
    ).toBe(400);
  }
});

test("sales reps can read their own activities but cannot override ownership", async () => {
  const mine = await request(app)
    .post("/api/v1/activities")
    .set("Authorization", auth(rep))
    .send({ type: "note", title: "Mine", metadata: { source: "manual" } });
  expect(mine.status).toBe(201);
  await request(app)
    .get("/api/v1/activities")
    .query({ performedBy: String(rep2._id) })
    .set("Authorization", auth(rep))
    .expect(400);
  const list = await request(app)
    .get("/api/v1/activities")
    .set("Authorization", auth(rep))
    .expect(200);
  expect(list.body.data.activities.map((a) => a._id)).toEqual([mine.body.data.activity._id]);
  expect(
    (
      await request(app)
        .get(`/api/v1/activities/${mine.body.data.activity._id}`)
        .set("Authorization", auth(rep2))
    ).status,
  ).toBe(404);
  expect(
    (
      await request(app)
        .delete(`/api/v1/activities/${mine.body.data.activity._id}`)
        .set("Authorization", auth(rep))
    ).status,
  ).toBe(403);
});

test("dashboard aggregates use company IDs and exclude other tenants", async () => {
  const ownContact = await Contact.create({
    name: "Own",
    company: owner.company,
    assignedTo: rep._id,
  });
  await Deal.create({
    title: "Own",
    company: owner.company,
    assignedTo: rep._id,
    contact: ownContact._id,
    stage: "won",
    value: 120,
  });
  for (const user of [owner, rep]) {
    const stats = await request(app)
      .get("/api/v1/dashboard/stats")
      .set("Authorization", auth(user));
    expect(stats.body.data.wonByCurrency).toEqual([
      { currency: "EGP", count: 1, value: "120", average: "120.00" },
    ]);
    expect(stats.body.data.salesCycleSampleSize).toBe(0);
    const pipeline = await request(app)
      .get("/api/v1/dashboard/pipeline")
      .set("Authorization", auth(user));
    expect(pipeline.body.data.pipeline).toEqual([
      { stage: "won", currency: "EGP", count: 1, totalValue: "120" },
    ]);
  }
  expect(
    (await request(app).get("/api/v1/dashboard/stats").set("Authorization", auth(rep2))).body.data
      .wonByCurrency,
  ).toEqual([]);
});

test("related-record updates cannot cross tenant boundaries", async () => {
  for (const resource of ["tasks", "activities"]) {
    const created = await request(app)
      .post(`/api/v1/${resource}`)
      .set("Authorization", auth(owner))
      .send({ title: "Own", type: "note" });
    const record = created.body.data[resource === "tasks" ? "task" : "activity"];
    expect(
      (
        await request(app)
          .patch(`/api/v1/${resource}/${record._id}`)
          .set("Authorization", auth(owner))
          .send({ relatedTo: "Contact", relatedId: contact._id })
      ).status,
    ).toBe(400);
  }
});

test("cookie expiry is calculated for each login", async () => {
  const now = Date.now();
  const clock = jest.spyOn(Date, "now");
  try {
    const expires = [];
    for (const offset of [0, 60000]) {
      clock.mockReturnValue(now + offset);
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: owner.email, password: "password123" });
      expect(res.status).toBe(200);
      expires.push(new Date(res.headers["set-cookie"][0].match(/Expires=([^;]+)/)[1]).getTime());
    }
    expect(expires[1] - expires[0]).toBe(60000);
  } finally {
    clock.mockRestore();
  }
});
