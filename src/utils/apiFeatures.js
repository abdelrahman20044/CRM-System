const AppError = require("./appError");
const { z } = require("zod");
const fields = {
  Contact: "name email phone source status",
  Deal: "title stage value currency contact expectedCloseDate closedAt",
  Task: "title status priority dueDate completedAt relatedTo relatedId",
  Activity: "type title relatedTo relatedId",
  User: "name email role isActive",
};
const extra = {
  Contact: "notes assignedTo",
  Deal: "notes assignedTo",
  Task: "description assignedTo createdBy",
  Activity: "description metadata performedBy",
  User: "",
};
const ranges = [
  "value",
  "createdAt",
  "updatedAt",
  "dueDate",
  "expectedCloseDate",
  "closedAt",
  "completedAt",
];
function invalid() {
  throw new AppError("Invalid or unsupported list query", 400);
}
function scalar(model, key, value) {
  if (typeof value !== "string" || !value.trim() || value.length > 200) invalid();
  if (key === "value" && !/^\d{1,13}(\.\d{1,2})?$/.test(value)) invalid();
  if (
    ranges.includes(key) &&
    key !== "value" &&
    !z.union([z.iso.date(), z.iso.datetime({ offset: true })]).safeParse(value).success
  )
    invalid();
  if (["contact", "relatedId"].includes(key) && !/^([a-f\d]{24})$/i.test(value)) invalid();
  if (key === "isActive" && !["true", "false"].includes(value)) invalid();
  const choices = model.schema.path(key)?.enumValues;
  if (choices?.length && !choices.includes(value)) invalid();
  return value;
}
function list(value, allowed) {
  if (typeof value !== "string") invalid();
  const parts = value.split(",");
  const keys = parts.map((p) => p.replace(/^-/, ""));
  if (new Set(keys).size !== keys.length || keys.some((k) => !allowed.includes(k))) invalid();
  return parts;
}
function integer(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) invalid();
  return Number(value);
}
function pagination(query) {
  const page = integer(query.page, 1, 1000),
    limit = integer(query.limit, 100, 100);
  return { skip: (page - 1) * limit, limit };
}
class ApiFeatures {
  constructor(query, queryString) {
    this.query = query;
    this.queryString = queryString;
    this.model = query.model;
    this.keys = [...fields[this.model.modelName].split(" "), "createdAt", "updatedAt"];
  }
  filter() {
    const filter = {};
    for (const [key, value] of Object.entries(this.queryString)) {
      if (["sort", "limit", "fields", "page"].includes(key)) continue;
      if (!this.keys.includes(key)) invalid();
      if (typeof value === "string") filter[key] = scalar(this.model, key, value);
      else {
        if (!ranges.includes(key) || !value || Array.isArray(value) || !Object.keys(value).length)
          invalid();
        filter[key] = {};
        for (const [op, v] of Object.entries(value)) {
          if (!["gt", "gte", "lt", "lte"].includes(op)) invalid();
          filter[key]["$" + op] = scalar(this.model, key, v);
        }
      }
    }
    this.query = this.query.find(filter);
    return this;
  }
  sort() {
    const parts = list(this.queryString.sort ?? "-createdAt", this.keys);
    if (parts.length > 3) invalid();
    this.query = this.query.sort([...parts, "_id"].join(" "));
    return this;
  }
  limitFields() {
    const value = this.queryString.fields;
    if (value === undefined) this.query = this.query.select("-__v");
    else {
      const parts = list(value, [
        ...this.keys,
        "_id",
        "company",
        ...extra[this.model.modelName].split(" ").filter(Boolean),
      ]);
      if (parts.some((p) => p.startsWith("-") !== parts[0].startsWith("-"))) invalid();
      this.query = this.query.select(parts.join(" "));
    }
    return this;
  }
  paginate() {
    const { skip, limit } = pagination(this.queryString);
    this.query = this.query.skip(skip).limit(limit);
    return this;
  }
}
module.exports = ApiFeatures;
module.exports.pagination = pagination;
