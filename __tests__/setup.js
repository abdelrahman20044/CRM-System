const mongoose = require("mongoose");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "disposable-test-secret-never-use-in-production";
process.env.EXPIRES_IN = "1h";
process.env.JWT_COOKIE_EXPIRES_IN = "1";

const connectTestDB = async () => {
  const uri = process.env.TEST_DATABASE;
  // Never infer a destructive test database from application configuration.
  if (!uri || !/^mongodb:\/\/(127\.0\.0\.1|localhost|mongo)(:\d+)?\/crm-test(?:[?]|$)/.test(uri)) {
    throw new Error("TEST_DATABASE must explicitly target a local disposable crm-test database");
  }
  await mongoose.connect(uri);
  await Promise.all([
    require("../src/models/User").init(),
    require("../src/models/Company").init(),
  ]);
};
const disconnectTestDB = async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  }
};
module.exports = { connectTestDB, disconnectTestDB };
