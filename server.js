require("dotenv").config({ path: "./config.env", quiet: true });
const mongoose = require("mongoose");
mongoose.set("autoIndex", false);
const environment = require("./src/config/environment");
const connectDB = require("./src/config/db");
let server,
  stopping = false;

async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  const deadline = setTimeout(() => process.exit(1), 15000);
  deadline.unref();
  try {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  } catch {
    process.exitCode = 1;
  }
}
async function start() {
  const config = environment();
  const app = require("./src/app");
  await connectDB();
  await require("./src/config/indexes").ready();
  if (stopping) return mongoose.disconnect();
  server = app.listen(config.PORT, () => console.log("CRM listening on port", config.PORT));
  server.on("error", () => shutdown(1));
}
if (require.main === module) {
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => shutdown(0));
  for (const event of ["uncaughtException", "unhandledRejection"])
    process.on(event, () => {
      console.error(event);
      shutdown(1);
    });
  start().catch((error) => {
    console.error(
      error.message?.startsWith("Invalid settings:") || error.message?.startsWith("Stop writers")
        ? error.message
        : "Startup failed. Verify MongoDB connectivity and index configuration.",
    );
    shutdown(1);
  });
} else {
  module.exports = require("./src/app");
}
