jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));
const nodemailer = require("nodemailer");
const sendEmail = require("../../src/utils/email");
test("SMTP uses verified TLS and retains the password-reset message contract", async () => {
  process.env.EMAIL_FROM = "sender@example.test";
  const sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReturnValue({ sendMail });
  await sendEmail({
    email: "user@example.com",
    subject: "Reset password",
    message: "https://frontend.example.com/reset-password/token",
  });
  expect(nodemailer.createTransport.mock.calls[0][0].tls?.rejectUnauthorized).not.toBe(false);
  expect(sendMail).toHaveBeenCalledWith(
    expect.objectContaining({
      from: "sender@example.test",
      to: "user@example.com",
      subject: "Reset password",
      text: "https://frontend.example.com/reset-password/token",
    }),
  );
});
test("Nodemailer supports the existing message fields after its security update", async () => {
  const real = jest.requireActual("nodemailer");
  const result = await real.createTransport({ jsonTransport: true }).sendMail({
    from: "crm@example.com",
    to: "user@example.com",
    subject: "Reset password",
    text: "Reset URL",
  });
  expect(JSON.parse(result.message).text).toBe("Reset URL");
});
