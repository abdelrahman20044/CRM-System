const catchAsync = require("../../src/utils/catchAsync");
test.each([false, true])("forwards errors from handlers (async=%s)", async (asyncHandler) => {
  const err = new Error("failure");
  const next = jest.fn();
  const handler = asyncHandler
    ? async () => {
        throw err;
      }
    : () => {
        throw err;
      };
  catchAsync(handler)({}, {}, next);
  await new Promise(setImmediate);
  expect(next).toHaveBeenCalledWith(err);
});
test("accepts a synchronous handler returning a response", async () => {
  const next = jest.fn();
  const res = { json: jest.fn().mockReturnThis() };
  catchAsync((req, response) => response.json({ status: "success" }))({}, res, next);
  await new Promise(setImmediate);
  expect(res.json).toHaveBeenCalledWith({ status: "success" });
  expect(next).not.toHaveBeenCalled();
});
