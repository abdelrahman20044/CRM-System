// The npm scripts enable VM modules for the MongoDB driver's dynamic Node imports.
module.exports = {
  testEnvironment: "node",
  testMatch: ["**/__tests__/**/*.test.js"],
  testTimeout: 30000,
  verbose: true,
};
