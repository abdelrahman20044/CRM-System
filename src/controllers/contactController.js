const transaction = require("../utils/transaction");
const { lockActor, memberView, activeMember, restrictDelete } = require("../utils/validateRelated");
const Contact = require("../models/Contact");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");
const APIFeatures = require("../utils/apiFeatures");
const buildFilter = require("../utils/buildfilter");

exports.getAllContacts = catchAsync(async (req, res, next) => {
  const query = buildFilter(req);

  const features = new APIFeatures(Contact.find(query), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const contacts = await features.query.populate(memberView(req));

  res.status(200).json({
    status: "success",
    results: contacts.length,
    data: { contacts },
  });
});

exports.getContact = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id);

  const contact = await Contact.findOne(filter).populate(memberView(req));

  if (!contact) {
    return next(new AppError("No contact found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { contact },
  });
});

exports.createContact = catchAsync(async (req, res, next) => {
  // req.body is already validated & whitelisted by Zod
  const contact = await transaction(async (session) => {
    await lockActor(req, session);
    return new Contact({
      ...req.body,
      assignedTo: req.user._id,
      company: req.user.company._id,
    }).save({ session });
  });

  res.status(201).json({
    status: "success",
    data: { contact },
  });
});

exports.assignContact = catchAsync(async (req, res) => {
  const contact = await transaction(async (session) => {
    await lockActor(req, session);
    await activeMember(req, req.body.assignedTo, session);
    const current = await Contact.findOneAndUpdate(
      buildFilter(req, req.params.id),
      { assignedTo: req.body.assignedTo },
      { new: true, runValidators: true, session },
    ).populate(memberView(req));
    if (!current) throw new AppError("Contact not found", 404);
    return current;
  });
  res.json({ status: "success", data: { contact } });
});

exports.updateContact = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id);

  // req.body is already whitelisted by Zod (no company/assignedTo possible)
  const contact = await Contact.findOneAndUpdate(filter, req.body, {
    new: true,
    runValidators: true,
  }).populate(memberView(req));

  if (!contact) {
    return next(new AppError("No contact found with that ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { contact },
  });
});

exports.deleteContact = catchAsync(async (req, res) => {
  await transaction(async (session) => {
    await lockActor(req, session);
    await restrictDelete(Contact, buildFilter(req, req.params.id), session);
  });
  res.status(204).end();
});
