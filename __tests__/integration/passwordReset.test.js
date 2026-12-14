const request = require("supertest");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const { connectTestDB, disconnectTestDB } = require("../setup");
const { startSMTP } = require("../helpers/smtp");
jest.mock("../../src/config/db", () => jest.fn().mockResolvedValue());
const app = require("../../src/app");
const User = require("../../src/models/User");
const Company = require("../../src/models/Company");
let smtp, owner, transportSpy;
const originalTransport = nodemailer.createTransport.bind(nodemailer);
const password = "initial-password";
const requestReset = () =>
  request(app).post("/api/v1/auth/forgotPassword").send({ email: owner.email });
const lastToken = () => {
  // Nodemailer wraps long plain-text lines using quoted-printable soft line breaks.
  const text = smtp.messages
    .at(-1)
    .text.replace(/=\r?\n/g, "")
    .replace(/=3D/g, "=");
  const match = text.match(/https:\/\/frontend\.example\.com\/reset-password\/([a-f0-9]{64})/);
  expect(match).not.toBeNull();
  return match[1];
};
const reset = (token, newPassword = "updated-password") =>
  request(app)
    .patch(`/api/v1/auth/resetPassword/${token}`)
    .send({ password: newPassword, passwordConfirm: newPassword });
beforeAll(async () => {
  await connectTestDB();
  smtp = await startSMTP();
  process.env.EMAIL_FROM = "sender@example.test";
  process.env.EMAIL_HOST = "127.0.0.1";
  process.env.EMAIL_PORT = String(smtp.port);
  process.env.EMAIL_USERNAME = "isolated-user";
  process.env.EMAIL_PASSWORD = "isolated-password";
  process.env.FRONTEND_URL = "https://frontend.example.com";
  // Extend only the test transport's trust store with the isolated SMTP certificate.
  transportSpy = jest
    .spyOn(nodemailer, "createTransport")
    .mockImplementation((options) =>
      originalTransport({ ...options, tls: { ...options.tls, ca: smtp.cert } }),
    );
});
beforeEach(async () => {
  await User.deleteMany({});
  await Company.deleteMany({});
  const company = await Company.create({
    name: "Reset test",
    address: "Test",
    email: "reset-company@example.com",
    phone: "123",
  });
  owner = await User.create({
    name: "Reset owner",
    email: "reset-owner@example.com",
    company: company._id,
    password,
    passwordConfirm: password,
    role: "owner",
  });
  smtp.messages.length = 0;
  smtp.rejectDelivery(false);
});
afterAll(async () => {
  transportSpy?.mockRestore();
  if (smtp) await smtp.close();
  for (const name of [
    "EMAIL_FROM",
    "EMAIL_HOST",
    "EMAIL_PORT",
    "EMAIL_USERNAME",
    "EMAIL_PASSWORD",
    "FRONTEND_URL",
  ])
    delete process.env[name];
  await disconnectTestDB();
});

test("delivers an encrypted reset email, stores only a 10-minute token hash, and resets the password", async () => {
  const res = await requestReset();
  expect(res.status).toBe(200);
  expect(smtp.messages).toHaveLength(1);
  expect(smtp.messages[0].secure).toBe(true);
  expect(smtp.messages[0].recipients).toEqual([owner.email]);
  const token = lastToken();
  expect(JSON.stringify(res.body)).not.toContain(token);
  const stored = await User.findById(owner._id).select("+passwordResetToken +passwordResetExpires");
  expect(stored.passwordResetToken).toBe(crypto.createHash("sha256").update(token).digest("hex"));
  expect(stored.passwordResetExpires.getTime() - Date.now()).toBeGreaterThan(9 * 60000);
  expect(stored.passwordResetExpires.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60000);
  const oldToken = jwt.sign(
    { id: owner._id, iat: Math.floor(Date.now() / 1000) - 60 },
    process.env.JWT_SECRET,
  );
  const changed = await reset(token);
  expect(changed.status).toBe(200);
  expect(changed.body.token).toBeDefined();
  expect(changed.body.data.user.password).toBeUndefined();
  expect(
    (await request(app).post("/api/v1/auth/login").send({ email: owner.email, password })).status,
  ).toBe(401);
  expect(
    (
      await request(app)
        .post("/api/v1/auth/login")
        .send({ email: owner.email, password: "updated-password" })
    ).status,
  ).toBe(200);
  expect(
    (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${changed.body.token}`))
      .status,
  ).toBe(200);
  expect(
    (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${oldToken}`)).status,
  ).toBe(401);
  expect((await reset(token)).status).toBe(400);
  const cleared = await User.findById(owner._id).select(
    "+passwordResetToken +passwordResetExpires",
  );
  expect(cleared.passwordResetToken).toBeUndefined();
  expect(cleared.passwordResetExpires).toBeUndefined();
});

test("rejects invalid, expired and superseded tokens and invalid password confirmation", async () => {
  expect((await reset("a".repeat(64))).status).toBe(400);
  await requestReset();
  const first = lastToken();
  await requestReset();
  const second = lastToken();
  expect(second).not.toBe(first);
  expect((await reset(first)).status).toBe(400);
  const mismatch = await request(app)
    .patch(`/api/v1/auth/resetPassword/${second}`)
    .send({ password: "new-password", passwordConfirm: "mismatch" });
  expect(mismatch.status).toBe(400);
  await User.updateOne({ _id: owner._id }, { passwordResetExpires: new Date(Date.now() - 1000) });
  expect((await reset(second)).status).toBe(400);
  expect(
    (await request(app).post("/api/v1/auth/login").send({ email: owner.email, password })).status,
  ).toBe(200);
});

test("clears reset credentials on real SMTP failure without exposing the error", async () => {
  smtp.rejectDelivery(true);
  const logged = jest.spyOn(console, "log").mockImplementation(() => {});
  try {
    const res = await requestReset();
    expect(res.status).toBe(200);
    const unknown = await request(app)
      .post("/api/v1/auth/forgotPassword")
      .send({ email: "absent@example.test" })
      .expect(200);
    expect(res.body).toEqual(unknown.body);
    expect(res.body.stack).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("isolated");
    const user = await User.findById(owner._id).select("+passwordResetToken +passwordResetExpires");
    expect(user.passwordResetToken).toBeUndefined();
    expect(user.passwordResetExpires).toBeUndefined();
  } finally {
    logged.mockRestore();
  }
});

test("rejects an untrusted SMTP certificate using the actual mail utility", async () => {
  transportSpy.mockImplementationOnce((options) => originalTransport(options));
  const sendEmail = require("../../src/utils/email");
  await expect(
    sendEmail({
      email: owner.email,
      subject: "Isolated TLS test",
      message: "No production delivery",
    }),
  ).rejects.toMatchObject({
    code: "ESOCKET",
    message: expect.stringMatching(/self.signed|certificate/i),
  });
  expect(smtp.messages).toHaveLength(0);
});

test("a reset token can be consumed only once under concurrent requests", async () => {
  await requestReset();
  const token = lastToken();
  const responses = await Promise.all([
    reset(token, "concurrent-password-one"),
    reset(token, "concurrent-password-two"),
  ]);
  expect(responses.map((res) => res.status).sort()).toEqual([200, 400]);
});

test("reset invalidates a token issued immediately before the password change", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(Math.floor(Date.now() / 1000) * 1000 + 500);
  try {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: owner.email, password });
    expect(login.status).toBe(200);
    await requestReset();
    const changed = await reset(lastToken());
    expect(changed.status).toBe(200);
    expect(
      (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${login.body.token}`))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", `Bearer ${changed.body.token}`)
      ).status,
    ).toBe(200);
  } finally {
    clock.mockRestore();
  }
});

test("password updates revoke same-second and legacy JWTs while the replacement token works", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(Math.floor(Date.now() / 1000) * 1000 + 500);
  try {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: owner.email, password });
    const legacy = jwt.sign({ id: owner._id }, process.env.JWT_SECRET);
    expect(
      (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${legacy}`)).status,
    ).toBe(200);
    const changed = await request(app)
      .patch("/api/v1/auth/updatePassword")
      .set("Authorization", `Bearer ${login.body.token}`)
      .send({
        passwordCurrent: password,
        password: "new-update-password",
        passwordConfirm: "new-update-password",
      });
    expect(changed.status).toBe(200);
    for (const token of [login.body.token, legacy]) {
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`)).status,
      ).toBe(401);
    }
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", `Bearer ${changed.body.token}`)
      ).status,
    ).toBe(200);
  } finally {
    clock.mockRestore();
  }
});

test("an earlier rejected delivery cannot clear a later reset", async () => {
  let rejectEarly, started;
  const sending = new Promise((resolve) => {
    started = resolve;
  });
  transportSpy.mockImplementationOnce(() => ({
    sendMail: () =>
      new Promise((resolve, reject) => {
        rejectEarly = reject;
        started();
      }),
  }));
  const early = requestReset().then((res) => res.body);
  await sending;
  const later = await requestReset();
  const token = lastToken();
  rejectEarly(new Error("private SMTP details"));
  expect(await early).toEqual(later.body);
  await reset(token).expect(200);
});
test("only one concurrent password update succeeds and pending recovery is revoked", async () => {
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: owner.email, password });
  await requestReset();
  const token = lastToken();
  const update = (p) =>
    request(app)
      .patch("/api/v1/auth/updatePassword")
      .set("Authorization", "Bearer " + login.body.token)
      .send({ passwordCurrent: password, password: p, passwordConfirm: p });
  const results = await Promise.all([update("first-choice"), update("second-choice")]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  await reset(token).expect(400);
});
