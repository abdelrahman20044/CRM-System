// Local disposable replica only. Never touch DATABASE or the test suite's database.
const mongoose = require("mongoose");
const { randomBytes } = require("node:crypto");
const Contact = require("../src/models/Contact");
const Deal = require("../src/models/Deal");
const Task = require("../src/models/Task");
const Activity = require("../src/models/Activity");
const History = require("../src/models/DealStageHistory");
const { stats, pipeline } = require("../src/utils/sales");
const id = () => new mongoose.Types.ObjectId();
const companies = [id(), id()],
  reps = Array.from({ length: 10 }, id);
const target = { company: companies[0], assignedTo: reps[0] };
const sort = { createdAt: -1, _id: 1 };
async function populate() {
  const rows = { Contact: [], Deal: [], Task: [], Activity: [], DealStageHistory: [] };
  for (let i = 0; i < 10000; i++) {
    const company = companies[i % 2],
      assignedTo = reps[Math.floor(i / 2) % 10];
    const createdAt = new Date(1600000000000 + i * 60000);
    const base = { company, assignedTo, createdAt, updatedAt: createdAt };
    const contact = id(),
      deal = id();
    const stage = ["lead", "proposal", "won", "lost", "qualified"][Math.floor(i / 20) % 5];
    rows.Contact.push({ ...base, _id: contact, name: "Prospect " + i, status: "new" });
    rows.Deal.push({
      ...base,
      _id: deal,
      contact,
      stage,
      value: 100 + i,
      currency: i % 3 ? "EGP" : "USD",
      title: "Offer " + i,
      stageSequence: stage === "won" ? 1 : 0,
    });
    rows.DealStageHistory.push({
      company,
      deal,
      actor: assignedTo,
      kind: "created",
      stage: stage === "won" ? "lead" : stage,
      sequence: 0,
      occurredAt: createdAt,
    });
    if (stage === "won") {
      const closedAt = new Date(+createdAt + 86400000);
      rows.Deal.at(-1).closedAt = closedAt;
      rows.Deal.at(-1).updatedAt = closedAt;
      rows.DealStageHistory.push({
        company,
        deal,
        actor: assignedTo,
        kind: "transition",
        stage,
        previousStage: "lead",
        sequence: 1,
        occurredAt: closedAt,
      });
    }
    rows.Task.push({
      ...base,
      createdBy: assignedTo,
      title: "Call " + i,
      status: stage === "lead" ? "completed" : "pending",
      dueDate: createdAt,
    });
    rows.Activity.push({
      company,
      performedBy: assignedTo,
      createdAt,
      type: "call",
      title: "Intro " + i,
      relatedTo: "Deal",
      relatedId: deal,
    });
  }
  for (const Model of [Contact, Deal, Task, Activity, History])
    await Model.collection.insertMany(rows[Model.modelName]);
}
function plan(node) {
  if (!node) return "";
  return (
    (node.stage || "") +
    (node.indexName ? "(" + node.indexName + ")" : "") +
    (node.inputStage ? ">" + plan(node.inputStage) : "")
  );
}
async function compare(Model, filter, reports = false) {
  const collection = Model.collection;
  const db = mongoose.connection.db;
  const size = async () => (await db.command({ collStats: collection.name })).totalIndexSize;
  // Reproduce the original indexes only inside this random benchmark database.
  const name = "rep_list";
  const key = (await collection.indexes()).find((i) => i.name === name).key;
  await collection.dropIndex(name);
  if (Model === Deal) await collection.createIndex({ company: 1, assignedTo: 1, createdAt: -1 });
  if (Model === Task) await collection.createIndex({ company: 1, assignedTo: 1, status: 1 });
  const before = await size();
  for (const phase of ["before", "after"]) {
    if (phase === "after") await collection.createIndex(key, { name });
    const queries = { list: [{ $match: filter }, { $sort: sort }, { $limit: 25 }] };
    if (reports) {
      queries.pipeline = pipeline(filter);
      queries.stats = stats(filter);
    }
    for (const [query, stages] of Object.entries(queries)) {
      const explain = await collection.aggregate(stages).explain("executionStats");
      const cursor = explain.stages?.[0].$cursor || explain;
      const winning = cursor.queryPlanner.winningPlan;
      const p = plan(winning.queryPlan || winning);
      const execution = cursor.executionStats;
      console.log(
        "PLAN",
        JSON.stringify({
          model: Model.modelName,
          phase,
          query,
          plan: p,
          blockingSort: p.includes("SORT>") || Boolean(explain.stages?.some((s) => s.$sort)),
          docs: execution.totalDocsExamined,
          keys: execution.totalKeysExamined,
          returned: explain.stages?.at(-1).nReturned ?? execution.nReturned,
          ms: execution.executionTimeMillis,
          extraBytes: (await size()) - before,
        }),
      );
    }
  }
}
async function run() {
  const uri = process.env.TEST_DATABASE;
  if (
    !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/crm-test\?replicaSet=rs0(&directConnection=true)?$/.test(
      uri,
    )
  )
    throw Error("Supply a local replica-set TEST_DATABASE");
  const dbName = "crm_bench_" + randomBytes(12).toString("hex");
  await mongoose.connect(uri, { dbName, autoIndex: false, autoCreate: false });
  if (mongoose.connection.name !== dbName) throw Error("Unexpected database");
  try {
    await require("../src/config/indexes").ready();
    await populate();
    await compare(Contact, target);
    await compare(Deal, { ...target, archivedAt: null }, true);
    await compare(Task, { ...target, status: "pending" });
    await compare(Activity, { company: target.company, performedBy: target.assignedTo });
  } finally {
    await mongoose.connection.dropDatabase();
  }
}
run()
  .catch((e) => {
    console.error("Explain failed", e.name, e.code);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
