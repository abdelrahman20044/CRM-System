const request = require("supertest");
const { connectTestDB, disconnectTestDB } = require("../setup");
const app = require("../../src/app");
const History = require("../../src/models/DealStageHistory");
const Deal = require("../../src/models/Deal");
const Contact = require("../../src/models/Contact");
const api = (method, path, token = owner.token) =>
  request(app)
    [method]("/api/v1/" + path)
    .set("Authorization", "Bearer " + token);
const create = async (path, data) => (await api("post", path).send(data).expect(201)).body.data;
const patch = (path, data) => api("patch", path).send(data);
const register = async (n) =>
  (
    await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: n,
        email: n + "@example.test",
        companyName: n,
        companyAddress: "Local",
        companyEmail: "co" + n + "@example.test",
        companyPhone: "123",
        password: "fixture-only",
        passwordConfirm: "fixture-only",
      })
      .expect(201)
  ).body;
let owner, other, contact, rep;
beforeAll(async () => {
  await connectTestDB();
  owner = await register("A");
  other = await register("B");
  contact = (
    await create("contacts", {
      name: "options",
      email: "private@example.test",
      phone: "123",
      source: "website",
      status: "qualified",
    })
  ).contact;
  rep = (
    await create("users", {
      name: "Rep",
      email: "rep@example.test",
      password: "fixture-only",
      passwordConfirm: "fixture-only",
    })
  ).user;
  rep.token = (
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: rep.email, password: "fixture-only" })
  ).body.token;
});
afterAll(disconnectTestDB);
async function makeDeal() {
  return (
    await create("deals", { title: "Offer", contact: contact._id, value: 12.34, currency: "USD" })
  ).deal;
}
test("literal filters, malformed queries and PATCH preservation", async () => {
  expect((await api("get", "contacts?name=options")).body.results).toBe(1);
  for (const q of [
    "limit=1&limit=2",
    "status[$ne]=new",
    "fields=password",
    "page=0",
    "name[regex]=x",
  ])
    await api("get", "contacts?" + q).expect(400);
  expect(
    (await patch("contacts/" + contact._id, { name: "Edited" })).body.data.contact,
  ).toMatchObject({ status: "qualified", source: "website" });
  const deal = await makeDeal();
  const path = "deals/" + deal._id;
  expect((await patch(path, { title: "Changed" })).body.data.deal).toMatchObject({
    value: 12.34,
    currency: "USD",
  });
  for (const body of [{}, { title: "  " }, { currency: "ABC" }, { value: 1.001 }])
    await patch(path, body).expect(400);
});
test("concurrent duplicate transitions, no-op, terminal guard and reopening", async () => {
  const deal = await makeDeal(),
    path = "deals/" + deal._id;
  const stage = (s) => patch(path + "/stage", { stage: s });
  const a = await Promise.all([stage("won"), stage("won")]);
  expect(a.map((r) => r.status)).toEqual([200, 200]);
  expect(a[0].body.data.deal.closedAt).toBeTruthy();
  expect(a[1].body.data.deal.closedAt).toBe(a[0].body.data.deal.closedAt);
  await stage("lost").expect(409);
  expect((await stage("proposal")).body.data.deal.closedAt).toBeUndefined();
  const competing = await Promise.all([stage("won"), stage("lost")]);
  expect(competing.map((r) => r.status).sort()).toEqual([200, 409]);
  const history = (await api("get", path + "/history")).body.data.history;
  expect(history.map((e) => e.sequence)).toEqual([0, 1, 2, 3]);
  expect(history.map((e) => e.previousStage)).toEqual([null, "lead", "won", "proposal"]);
  expect(history.every((e) => e.actor === owner.data.user._id && e.occurredAt)).toBe(true);
  await api("get", path + "/history", other.token).expect(404);
  await api("get", path + "/history", rep.token).expect(404);
  await patch(path + "/assign", { assignedTo: rep._id }).expect(200);
  await api("get", path + "/history", rep.token).expect(200);
  const view = (await api("get", path, rep.token)).body.data.deal.contact;
  expect(Object.keys(view).sort()).toEqual(["_id", "name", "status"]);
  await api("get", "contacts/" + contact._id, rep.token).expect(404);
});
test("history insertion failure rolls back a real stage write", async () => {
  const deal = await makeDeal();
  const spy = jest.spyOn(History, "create").mockRejectedValueOnce(new Error("simulated failure"));
  try {
    await patch("deals/" + deal._id + "/stage", { stage: "lost" }).expect(500);
  } finally {
    spy.mockRestore();
  }
  expect((await Deal.findById(deal._id)).stage).toBe("lead");
  expect(await History.countDocuments({ deal: deal._id })).toBe(1);
});
test("legacy deal baseline never invents a timestamp or actor", async () => {
  const legacy = await Deal.create({
    title: "Legacy",
    contact: contact._id,
    company: contact.company,
    assignedTo: owner.data.user._id,
    stage: "proposal",
  });
  const path = "deals/" + legacy.id;
  const baseline = {
    kind: "baseline",
    stage: "proposal",
    actor: null,
    occurredAt: null,
    previousStage: null,
  };
  expect((await api("get", path + "/history")).body.data.history[0]).toMatchObject(baseline);
  await patch(path + "/stage", { stage: "won" }).expect(200);
  expect((await api("get", path + "/history")).body.data.history[0]).toMatchObject(baseline);
});
test("task lifecycle across both paths and restrictive deletion chain", async () => {
  const deal = await makeDeal();
  const task = (
    await create("tasks", {
      title: "Call",
      priority: "urgent",
      relatedTo: "Deal",
      relatedId: deal._id,
    })
  ).task;
  const path = "tasks/" + task._id;
  const done = (await patch(path, { status: "completed" })).body.data.task;
  expect(done.completedAt).toBeTruthy();
  expect((await patch(path + "/status", { status: "completed" })).body.data.task.completedAt).toBe(
    done.completedAt,
  );
  expect((await patch(path, { title: "Edited" })).body.data.task).toMatchObject({
    status: "completed",
    priority: "urgent",
  });
  await patch(path, { status: "canceled" }).expect(409);
  expect(
    (await patch(path + "/status", { status: "pending" })).body.data.task.completedAt,
  ).toBeUndefined();
  await create("activities", {
    title: "Note",
    type: "note",
    relatedTo: "Task",
    relatedId: task._id,
  });
  for (const target of [path, "deals/" + deal._id, "contacts/" + contact._id])
    await api("delete", target).expect(409);
});
test("concurrent link and parent removal cannot both commit", async () => {
  const parent = (await create("contacts", { name: "Target" })).contact;
  const [link, remove] = await Promise.all([
    api("post", "tasks").send({ title: "Call", relatedTo: "Contact", relatedId: parent._id }),
    api("delete", "contacts/" + parent._id),
  ]);
  expect([
    [201, 409],
    [400, 204],
  ]).toContainEqual([link.status, remove.status]);
  expect(Boolean(await Contact.exists({ _id: parent._id }))).toBe(link.status === 201);
});
test("cohort reporting separates currencies, cycles, reopened deals and overdue work", async () => {
  const get = async (path) =>
    (await api("get", "dashboard/" + path, other.token).expect(200)).body.data;
  const add = async (path, data) =>
    (await api("post", path, other.token).send(data).expect(201)).body.data;
  const empty = await get("stats");
  expect(empty).toMatchObject({ winRate: null, averageSalesCycleDays: null, wonByCurrency: [] });
  const { contact } = await add("contacts", { name: "Report" });
  const offer = async (value, currency, stage) =>
    (await add("deals", { title: "Offer", value, currency, stage, contact: contact._id })).deal;
  const deal = await offer(0.1, "USD", "proposal");
  const stage = (s) =>
    api("patch", "deals/" + deal._id + "/stage", other.token)
      .send({ stage: s })
      .expect(200);
  await stage("won");
  await offer(0.2, "USD", "won");
  await offer(42, "EGP", "won");
  await offer(40, "USD", "lost");
  await offer(100, "EUR", "lead");
  for (const status of ["completed", "pending", "canceled"])
    await add("tasks", { title: "Past", status, dueDate: "2020-01-01" });
  const stats = await get("stats");
  expect(stats).toMatchObject({
    overdueTasks: 1,
    winRate: 0.75,
    salesCycleSampleSize: 1,
    averageSalesCycleDays: expect.any(Number),
    openByCurrency: [{ currency: "EUR", count: 1, value: "100" }],
  });
  expect(stats.wonByCurrency).toEqual([
    { currency: "EGP", count: 1, value: "42", average: "42.00" },
    { currency: "USD", count: 2, value: "0.3", average: "0.15" },
  ]);
  expect((await get("pipeline")).pipeline).toContainEqual({
    stage: "won",
    currency: "USD",
    count: 2,
    totalValue: "0.3",
  });
  await stage("qualified");
  expect(await get("stats")).toMatchObject({ wonDeals: 2, openDeals: 2, salesCycleSampleSize: 0 });
  expect((await get("stats?to=" + encodeURIComponent(deal.createdAt))).totalDeals).toBe(0);
  expect((await get("stats?from=" + encodeURIComponent(deal.createdAt))).totalDeals).toBe(5);
  await api("get", "dashboard/stats?from=2024-02-01&to=2024-01-01").expect(400);
});
