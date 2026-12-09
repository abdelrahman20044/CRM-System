jest.mock("mongoose", () => ({ connection: { readyState: 0 }, connect: jest.fn() }));
const mongoose = require("mongoose");
const connectDB = require("../../src/config/db");
test("shares concurrent connection attempts, propagates failure and retries", async () => {
  process.env.DATABASE = "mongodb://localhost:27017/crm-test";
  let reject;
  mongoose.connect.mockImplementationOnce(
    () =>
      new Promise((resolve, fail) => {
        reject = fail;
      }),
  );
  const attempts = [connectDB(), connectDB()];
  expect(mongoose.connect).toHaveBeenCalledTimes(1);
  reject(new Error("unavailable"));
  const results = await Promise.allSettled(attempts);
  expect(results.every((r) => r.status === "rejected")).toBe(true);
  mongoose.connect.mockResolvedValueOnce({});
  await connectDB();
  expect(mongoose.connect).toHaveBeenCalledTimes(2);
});
