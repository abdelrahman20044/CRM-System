const buildFilter = (req, Id, ownerField = "assignedTo") => {
  const filter = { company: req.user.company._id || req.user.company };
  if (Id) filter._id = Id;
  if (req.user.role === "sales_rep") filter[ownerField] = req.user._id;
  return filter;
};

module.exports = buildFilter;
