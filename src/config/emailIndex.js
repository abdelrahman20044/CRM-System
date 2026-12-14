exports.emailIndex = {
  name: "email_per_company",
  unique: true,
  partialFilterExpression: { email: { $type: "string" } },
};
