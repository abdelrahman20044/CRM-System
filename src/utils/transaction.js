const mongoose = require("mongoose");
const AppError = require("./appError");
module.exports = async function transaction(work) {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if ((!hello.setName && hello.msg !== "isdbgrid") || hello.logicalSessionTimeoutMinutes == null)
    throw new AppError("Operation requires a MongoDB replica set", 503);
  return mongoose.connection.transaction(work, {
    readConcern: { level: "snapshot" },
    writeConcern: { w: "majority" },
  });
};
