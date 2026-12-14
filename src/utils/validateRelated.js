const AppError = require("./appError");
const buildFilter = require("./buildfilter");
const User = require("../models/User");
const Contact = require("../models/Contact");
const Deal = require("../models/Deal");
const Task = require("../models/Task");
const Activity = require("../models/Activity");
const models = { Contact, Deal, Task };

// Snapshot reads alone cannot conflict with a delete. Both writers must touch the parent.
async function lockTarget(Model, filter, session) {
  const result = await Model.updateOne(
    filter,
    { $inc: { __v: 1 } },
    { session, timestamps: false },
  );
  return result.matchedCount === 1;
}
async function lockActor(req, session) {
  if (
    !(await lockTarget(
      User,
      {
        _id: req.user._id,
        company: req.user.company._id,
        isActive: true,
        role: req.user.role,
        sessionVersion: req.user.sessionVersion || { $in: [0, null] },
      },
      session,
    ))
  )
    throw new AppError("Permissions changed", 403);
}
async function activeMember(req, id, session) {
  const filter = { _id: id, company: req.user.company._id, isActive: true };
  if (!(await lockTarget(User, filter, session)))
    throw new AppError("User not found in your company", 404);
}
async function validateRelated(req, session, current = {}) {
  const relatedTo = req.body.relatedTo ?? current.relatedTo;
  const relatedId = req.body.relatedId ?? current.relatedId;
  if (!relatedTo && !relatedId) return;
  if (!relatedTo || !relatedId || !Object.hasOwn(models, relatedTo))
    throw new AppError("Supply both relationship fields", 400);
  const filter = buildFilter(req, relatedId);
  if (relatedTo === "Deal") filter.archivedAt = null;
  if (!(await lockTarget(models[relatedTo], filter, session)))
    throw new AppError("Related record not found in your scope", 400);
}
async function restrictDelete(Model, filter, session) {
  const target = await Model.findOne(filter).session(session);
  if (!target) throw new AppError("Record not found", 404);
  const link = { company: target.company, relatedTo: Model.modelName, relatedId: target._id };
  if (
    (await Activity.exists(link).session(session)) ||
    (Model !== Task && (await Task.exists(link).session(session))) ||
    (Model === Contact &&
      (await Deal.exists({ company: target.company, contact: target._id }).session(session)))
  )
    throw new AppError("Record is still referenced", 409);
  // Retain the deal identity and contact reference behind immutable history.
  if (Model === Deal)
    await Deal.updateOne(filter, { $set: { archivedAt: new Date() } }, { session });
  else await Model.deleteOne(filter, { session });
}
function memberView(req, path = "assignedTo") {
  return { path, select: "name email", match: { company: req.user.company._id } };
}
module.exports = {
  lockActor,
  validateRelated,
  activeMember,
  restrictDelete,
  lockTarget,
  memberView,
};
