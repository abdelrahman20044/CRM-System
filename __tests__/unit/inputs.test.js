const ApiFeatures = require("../../src/utils/apiFeatures");
const Contact = require("../../src/models/Contact");
test.each(["gt", "options", "regex", "lte"])("literal %s", (name) => {
  expect(new ApiFeatures(Contact.find(), { name }).filter().query.getFilter()).toEqual({ name });
});
test.each([
  { page: "0" },
  { page: "-3" },
  { limit: "101" },
  { limit: "1.5" },
  { name: { regex: ".*" } },
  { createdAt: { gte: "yesterday" } },
  { value: "1" },
  { fields: "name,-phone" },
  { sort: "$where" },
])("rejects %j", (q) => {
  expect(() =>
    new ApiFeatures(Contact.find(), q).filter().sort().limitFields().paginate(),
  ).toThrow();
});
test.each(["Contact", "Task", "Deal"])("PATCH %s preserves omissions", (model) => {
  const schema = require("../../src/validators/" + model.toLowerCase() + "Validator")[
    "update" + model + "Schema"
  ];
  const patch = model === "Contact" ? { name: "Edited" } : { title: "Edited" };
  expect(schema.parse(patch)).toEqual(patch);
});
