const { SMTPServer } = require("smtp-server");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// A private, ephemeral certificate and loopback-only SMTP sink. Never forwards mail.
exports.startSMTP = async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "crm-smtp-"));
  const keyPath = path.join(directory, "key.pem");
  const certPath = path.join(directory, "cert.pem");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  const messages = [];
  let reject = false;
  const cert = fs.readFileSync(certPath);
  const server = new SMTPServer({
    key: fs.readFileSync(keyPath),
    cert,
    logger: false,
    onAuth(auth, session, callback) {
      if (auth.username !== "isolated-user" || auth.password !== "isolated-password") {
        return callback(new Error("Invalid isolated SMTP credentials"));
      }
      callback(null, { user: "isolated-user" });
    },
    onData(stream, session, callback) {
      const chunks = [];
      stream.on("data", (chunk) => chunks.push(chunk));
      stream.on("end", () => {
        if (reject) return callback(new Error("Isolated SMTP delivery rejected"));
        messages.push({
          text: Buffer.concat(chunks).toString(),
          secure: session.secure,
          recipients: session.envelope.rcptTo.map((entry) => entry.address),
        });
        callback();
      });
      stream.on("error", callback);
    },
  });
  server.on("error", () => {});
  await new Promise((resolve, reject) =>
    server.listen(0, "127.0.0.1", resolve).once("error", reject),
  );
  return {
    cert,
    messages,
    port: server.server.address().port,
    rejectDelivery(value) {
      reject = value;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
};
