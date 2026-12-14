const { connectTestDB, disconnectTestDB } = require("../setup");
const { migrateEmail, ready } = require("../../src/config/indexes");
const Contact = require("../../src/models/Contact");
const mongoose = require("mongoose");
beforeAll(connectTestDB);
afterAll(disconnectTestDB);
const id = () => new mongoose.Types.ObjectId();
const company = id(),
  assignedTo = id(),
  data = { name: "Sample", company, assignedTo };
test("fresh index, legacy replacement, readiness and repeat run", async () => {
  await ready();
  await Contact.create({ ...data, email: "contact@example.test" });
  await Contact.collection.dropIndex("email_per_company");
  await Contact.collection.createIndex({ company: 1, email: 1 }, { unique: true, sparse: true });
  await expect(ready()).rejects.toThrow(/migrate/);
  for (let n = 0; n < 2; n++)
    expect(await migrateEmail()).toEqual({ legacy: false, current: true });
  await ready();
  await Contact.create([data, data]);
  await expect(Contact.create({ ...data, email: "CONTACT@example.test" })).rejects.toMatchObject({
    code: 11000,
  });
  await Contact.create({ ...data, company: id(), email: "contact@example.test" });
  expect(await Contact.countDocuments()).toBe(4);
});
test("preflight refuses conflicts and unexpected indexes without deleting data", async () => {
  const collection = mongoose.connection.db.collection("migration_fixture");
  await migrateEmail(collection);
  await collection.dropIndex("email_per_company");
  await collection.insertMany([1, 2].map(() => ({ ...data, email: "same@example.test" })));
  await expect(migrateEmail(collection)).rejects.toThrow(/Duplicate/);
  await collection.createIndex({ company: 1, email: 1 });
  await expect(migrateEmail(collection)).rejects.toThrow(/Unexpected/);
  expect(await collection.countDocuments()).toBe(2);
});
