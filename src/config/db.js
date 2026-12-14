const mongoose = require("mongoose");
let connecting;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return;
  if (!connecting) {
    connecting = (async () => {
      if (!process.env.DATABASE) throw new Error("DATABASE is required");
      const uri = process.env.DATABASE.replace(
        "<db_password>",
        () => process.env.DATABASE_PASSWORD || "",
      );
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    })().finally(() => {
      connecting = undefined;
    });
  }
  return connecting;
};

module.exports = connectDB;
