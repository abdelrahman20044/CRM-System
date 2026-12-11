const AppError = require("./appError");
const buildFilter = require("./buildfilter");
const models = {
  Contact: require("../models/Contact"),
  Deal: require("../models/Deal"),
  Task: require("../models/Task"),
};

module.exports = async (req, current = {}) => {
  const relatedTo = req.body.relatedTo ?? current.relatedTo;
  const relatedId = req.body.relatedId ?? current.relatedId;
  if (!relatedTo && !relatedId) return;
  if (!relatedTo || !relatedId || !models[relatedTo]) {
    throw new AppError("relatedTo and relatedId must be supplied together", 400);
  }
  const entity = await models[relatedTo].exists(buildFilter(req, relatedId));
  if (!entity) throw new AppError("Related record not found in your scope", 400);
};
