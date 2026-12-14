const mongoose = require("mongoose");
const Company = require("../src/models/Company");
const User = require("../src/models/User");
const Contact = require("../src/models/Contact");
const Task = require("../src/models/Task");
const Activity = require("../src/models/Activity");
const Deal = require("../src/models/Deal");
const History = require("../src/models/DealStageHistory");
const transaction = require("../src/utils/transaction");
function guard(env) {
  if (
    env.NODE_ENV !== "development" ||
    !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/crm-demo(?:\?(?:replicaSet=rs0|directConnection=true)(?:&directConnection=true)?)?$/.test(
      env.DATABASE,
    ) ||
    !env.SEED_PASSWORD ||
    env.SEED_PASSWORD.length < 12 ||
    Buffer.byteLength(env.SEED_PASSWORD) > 72
  )
    throw Error("Use development, local crm-demo and a private SEED_PASSWORD (12 to 72 bytes)");
}
const day = (n) => new Date(Date.UTC(2025, 0, n));
async function seed(password) {
  if (
    !(
      (process.env.NODE_ENV === "test" && mongoose.connection.name === "crm-test") ||
      (process.env.NODE_ENV === "development" && mongoose.connection.name === "crm-demo")
    )
  )
    throw Error("Unsafe destination");
  const markers = mongoose.connection.db.collection("demo_seeds");
  return transaction(async (session) => {
    if (await markers.findOne({ _id: "sales-v1" }, { session })) return false;
    await markers.insertOne({ _id: "sales-v1" }, { session });
    for (const n of [1, 2]) {
      let sequence = 0;
      const id = () =>
        new mongoose.Types.ObjectId("cafe" + String(n) + String(++sequence).padStart(19, "0"));
      const stamp = () => ({ _id: id(), createdAt: day(1), updatedAt: day(1) });
      const company = id();
      await new Company({
        _id: company,
        name: "Sample team " + n,
        email: "team" + n + "@example.test",
        address: "Demo office",
        phone: "000",
        createdAt: day(1),
        updatedAt: day(1),
      }).save({ session, timestamps: false });
      const members = {};
      for (const role of ["owner", "admin", "manager", "sales_rep"]) {
        const user = new User({
          ...stamp(),
          company,
          role,
          name: "Demo " + role,
          email: role + n + "@example.test",
          password,
          passwordConfirm: password,
        });
        await user.save({ session, timestamps: false });
        members[role] = user._id;
      }
      for (const [i, stage] of ["lead", "qualified", "proposal", "won", "lost"].entries()) {
        const assignedTo = i % 2 ? members.manager : members.sales_rep;
        const base = { company, assignedTo };
        const contact = new Contact({
          ...stamp(),
          ...base,
          name: "Prospect " + i,
          source: ["website", "facebook", "referral", "cold_call", "other"][i],
          status: ["new", "contacted", "qualified", "qualified", "lost"][i],
        });
        await contact.save({ session, timestamps: false });
        const terminal = ["won", "lost"].includes(stage);
        const deal = new Deal({
          ...stamp(),
          ...base,
          contact: contact._id,
          title: "Package " + i,
          stage,
          stageSequence: i ? 1 : 0,
          value: 500 * (i + 1),
          currency: ["EGP", "USD", "EUR"][i % 3],
        });
        if (i) deal.updatedAt = day(i + 2);
        // Explicit fixture dates, independent of the operator's clock.
        if (terminal) deal.closedAt = day(i + 2);
        await deal.validate();
        await Deal.collection.insertOne(deal.toObject(), { session });
        const event = { company, deal: deal._id, actor: assignedTo };
        await new History({
          ...event,
          _id: id(),
          sequence: 0,
          stage: "lead",
          kind: "created",
          occurredAt: day(1),
        }).save({ session });
        if (i)
          await new History({
            ...event,
            _id: id(),
            sequence: 1,
            previousStage: "lead",
            stage,
            kind: "transition",
            occurredAt: deal.updatedAt,
          }).save({ session });
        const task = new Task({
          ...stamp(),
          ...base,
          title: "Follow up " + i,
          createdBy: members.owner,
          status: terminal ? "completed" : i ? "in-progress" : "pending",
          dueDate: day(8),
          relatedTo: "Deal",
          relatedId: deal._id,
        });
        if (terminal) {
          task.completedAt = day(7);
          task.updatedAt = day(7);
        }
        await task.validate();
        await Task.collection.insertOne(task.toObject(), { session });
        await new Activity({
          ...stamp(),
          company,
          performedBy: assignedTo,
          title: "Intro " + i,
          type: i % 2 ? "meeting" : "call",
          relatedTo: "Contact",
          relatedId: contact._id,
        }).save({ session, timestamps: false });
      }
    }
    return true;
  });
}
if (require.main === module) {
  require("dotenv").config({ path: "./config.env", quiet: true });
  (async () => {
    guard(process.env);
    await mongoose.connect(process.env.DATABASE, { autoIndex: false });
    await require("../src/config/indexes").ready();
    console.log(
      (await seed(process.env.SEED_PASSWORD)) ? "Seeded two demo teams" : "Already seeded",
    );
  })()
    .catch(() => {
      console.error(
        "Seed refused or failed. Check demo environment, replica set and conflicting data.",
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
module.exports = { guard, seed };
