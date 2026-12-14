const mongoose = require("mongoose");
const validator = require("validator");
const Contact = require("../models/Contact");
const models = [
  Contact,
  require("../models/Company"),
  require("../models/User"),
  require("../models/Deal"),
  require("../models/Task"),
  require("../models/Activity"),
  require("../models/DealStageHistory"),
];
const key = { company: 1, email: 1 };
const { emailIndex } = require("./emailIndex");
async function inspect(collection) {
  const indexes = await collection.indexes().catch((e) => {
    if (e.code === 26) return [];
    throw e;
  });
  let legacy = false,
    current = false;
  for (const i of indexes) {
    const same = JSON.stringify(i.key) === JSON.stringify(key);
    if (!same && i.name !== emailIndex.name) continue;
    if (!same || !i.unique || i.collation || i.hidden) throw Error("Unexpected contact index");
    if (i.name === "company_1_email_1" && i.sparse && !i.partialFilterExpression) legacy = true;
    else if (
      i.name === emailIndex.name &&
      !i.sparse &&
      JSON.stringify(i.partialFilterExpression) ===
        JSON.stringify(emailIndex.partialFilterExpression)
    )
      current = true;
    else throw Error("Unexpected contact index definition");
  }
  return { legacy, current };
}
async function migrateEmail(collection = Contact.collection) {
  const state = await inspect(collection);
  for await (const row of collection.find({}, { projection: { company: 1, email: 1 } })) {
    if (
      !(row.company instanceof mongoose.Types.ObjectId) ||
      (row.email !== undefined &&
        (typeof row.email !== "string" ||
          row.email !== row.email.trim().toLowerCase() ||
          !validator.isEmail(row.email)))
    )
      throw Error("Invalid company or noncanonical contact email. Review records before migrating");
  }
  const duplicate = await collection
    .aggregate([
      { $match: emailIndex.partialFilterExpression },
      { $group: { _id: { company: "$company", email: "$email" }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 1 },
    ])
    .next();
  if (duplicate) throw Error("Duplicate contact emails. Resolve manually before migrating");
  // Build under a distinct name first. A failed build leaves the old constraint intact.
  if (!state.current) await collection.createIndex(key, emailIndex);
  if (!(await inspect(collection)).current) throw Error("New index unavailable");
  if (state.legacy) await collection.dropIndex("company_1_email_1");
  return inspect(collection);
}
async function ready() {
  if ((await inspect(Contact.collection)).legacy)
    throw Error("Stop writers and run npm run migrate:contacts");
  for (const model of models) await model.createIndexes();
  if (!(await inspect(Contact.collection)).current) throw Error("Contact index unavailable");
}
module.exports = { inspect, migrateEmail, ready };
