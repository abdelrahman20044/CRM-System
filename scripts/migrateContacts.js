require("dotenv").config({ path: "./config.env", quiet: true });
const mongoose = require("mongoose");
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
const { migrateEmail } = require("../src/config/indexes");
async function run() {
  await require("../src/config/db")();
  console.log("Contact index state", await migrateEmail());
}
run()
  .catch((err) => {
    console.error(
      err.name === "Error" ? err.message : "Migration failed. Check data and index permissions",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
