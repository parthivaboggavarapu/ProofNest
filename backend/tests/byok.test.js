const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");
const cookieSignature = require("cookie-signature");
const { Store } = require("express-session");
const createApp = require("../app");
const { User, UserAiCredential } = require("../models");
const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");
const { encryptSecret, decryptSecret } = require("../utils/encryption");

class TestSessionStore extends Store {
  constructor() {
    super();
    this.sessions = new Map();
  }
  get(sid, cb) {
    const raw = this.sessions.get(sid);
    cb(null, raw ? JSON.parse(raw) : null);
  }
  set(sid, data, cb) {
    this.sessions.set(sid, JSON.stringify(data));
    if (cb) cb(null);
  }
  destroy(sid, cb) {
    this.sessions.delete(sid);
    if (cb) cb(null);
  }
}

const TEST_ENC_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const config = {
  NODE_ENV: "test",
  PORT: 4004,
  MONGO_URI: process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/proofnest_test",
  FRONTEND_URL: "http://localhost:5173",
  SESSION_SECRET: "byok-integration-test-secret-0123456789",
  TRUST_PROXY: 0,
  APP_TIMEZONE: "Asia/Kolkata",
  AI_SERVICE_URL: "http://127.0.0.1:8000",
  AI_SERVICE_API_KEY: "test-ai-service-key",
  AI_SERVICE_TIMEOUT_MS: 5000,
  USER_AI_KEY_ENCRYPTION_KEY: TEST_ENC_KEY,
};

test("BYOK OpenRouter Credential Encryption, Isolation & Forwarding", async (t) => {
  let dbConnected = false;
  let sessionStore;
  let app;
  let server;
  let port;
  const forwardedCalls = [];

  const mockAiClient = {
    chat: async ({ message, userOpenRouterKey }) => {
      forwardedCalls.push({ op: "chat", message, key: userOpenRouterKey });
      return {
        success: true,
        reply: `Answered using ${userOpenRouterKey ? userOpenRouterKey.slice(-4) : "none"}`,
        sources: [],
        confidence: 0.9,
        is_grounded: true,
      };
    },
    extractDocument: async ({ filename, userOpenRouterKey }) => {
      forwardedCalls.push({ op: "extract", filename, key: userOpenRouterKey });
      return {
        success: true,
        document_type: "INVOICE",
        confidence: 0.85,
        raw_text: "OCR text",
        extracted_data: {},
      };
    },
    classifyDocument: async ({ text, userOpenRouterKey }) => {
      forwardedCalls.push({ op: "classify", text, key: userOpenRouterKey });
      return { success: true, document_type: "INVOICE", confidence: 0.9 };
    },
  };

  const mockFetch = async (url, opts) => {
    const auth = opts && opts.headers && opts.headers.Authorization;
    if (url.includes("openrouter.ai/api/v1/key")) {
      if (auth === "Bearer sk-or-v1-valid-test-key-9999") {
        return new Response(JSON.stringify({ data: { label: "test" } }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }
    return new Response("{}", { status: 404 });
  };

  const request = (method, reqPath, { headers = {}, body = null, rawBody = null } = {}) =>
    new Promise((resolve, reject) => {
      const reqHeaders = {
        Origin: "http://localhost:5173",
        ...headers,
      };
      let payload = rawBody;
      if (body !== null && rawBody === null) {
        payload = Buffer.from(JSON.stringify(body));
        reqHeaders["Content-Type"] = "application/json";
        reqHeaders["Content-Length"] = payload.length;
      } else if (rawBody !== null) {
        reqHeaders["Content-Length"] = rawBody.length;
      }

      const req = http.request(
        { hostname: "127.0.0.1", port, method, path: reqPath, headers: reqHeaders },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            let json = null;
            try {
              json = JSON.parse(text);
            } catch {
              json = text;
            }
            resolve({ status: res.statusCode, body: json });
          });
        }
      );
      req.on("error", reject);
      if (payload) req.write(payload);
      req.end();
    });

  const makeCookie = (userId) => {
    const sid = "sid-" + Math.random().toString(36).slice(2);
    sessionStore.set(sid, {
      cookie: { maxAge: 86400000, httpOnly: true },
      userId: userId.toString(),
    });
    const signed = "s:" + cookieSignature.sign(sid, config.SESSION_SECRET);
    return `proofnest.sid=${encodeURIComponent(signed)}`;
  };

  t.before(async () => {
    await connectDB(config.MONGO_URI);
    dbConnected = true;
    sessionStore = new TestSessionStore();
    app = createApp(config, {
      sessionStoreFactory: () => sessionStore,
      aiClient: mockAiClient,
      fetchImpl: mockFetch,
    });
    server = http.createServer(app);
    await new Promise((resolve) =>
      server.listen(0, "127.0.0.1", () => {
        port = server.address().port;
        resolve();
      })
    );
  });

  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (dbConnected) await disconnectDB();
  });

  await t.test("AES-256-GCM encrypts, decrypts, and rejects tampered ciphertext", () => {
    const secret = "sk-or-v1-test-encryption-secret-1234";
    const encrypted = encryptSecret(secret, TEST_ENC_KEY);
    assert.notStrictEqual(encrypted.encryptedApiKey, secret);

    const decrypted = decryptSecret(encrypted, TEST_ENC_KEY);
    assert.strictEqual(decrypted, secret);

    // Tamper with authTag
    assert.throws(() =>
      decryptSecret(
        {
          ...encrypted,
          authTag: Buffer.from("tampered-auth-tag").toString("base64"),
        },
        TEST_ENC_KEY
      )
    );
  });

  await t.test("User can save, replace, verify, and delete their own OpenRouter key", async () => {
    const ts = Date.now();
    const user = await User.create({
      name: "BYOK User",
      email: `byok_${ts}@example.com`,
      password: "password123",
    });
    const cookie = makeCookie(user._id);

    // Initially not configured
    const status0 = await request("GET", "/api/ai/credentials/openrouter", {
      headers: { Cookie: cookie },
    });
    assert.strictEqual(status0.status, 200);
    assert.strictEqual(status0.body.data.configured, false);

    // Save key
    const saveRes = await request("PUT", "/api/ai/credentials/openrouter", {
      headers: { Cookie: cookie },
      body: { apiKey: "sk-or-v1-first-user-key-1111" },
    });
    assert.strictEqual(saveRes.status, 200);
    assert.strictEqual(saveRes.body.data.configured, true);
    assert.strictEqual(saveRes.body.data.maskedSuffix, "1111");
    assert.strictEqual(JSON.stringify(saveRes.body).includes("first-user-key"), false);

    // Verify stored in DB encrypted (plaintext not stored)
    const dbRaw = await UserAiCredential.findOne({ user: user._id }).select(
      "+encryptedApiKey +iv +authTag"
    );
    assert.ok(dbRaw.encryptedApiKey);
    assert.strictEqual(dbRaw.encryptedApiKey.includes("first-user-key"), false);

    // Replace key
    const replaceRes = await request("PUT", "/api/ai/credentials/openrouter", {
      headers: { Cookie: cookie },
      body: { apiKey: "sk-or-v1-valid-test-key-9999" },
    });
    assert.strictEqual(replaceRes.status, 200);
    assert.strictEqual(replaceRes.body.data.maskedSuffix, "9999");

    // Verify key using mocked OpenRouter /key endpoint
    const verifyRes = await request("POST", "/api/ai/credentials/openrouter/verify", {
      headers: { Cookie: cookie },
    });
    assert.strictEqual(verifyRes.status, 200);
    assert.strictEqual(verifyRes.body.data.valid, true);
    assert.strictEqual(verifyRes.body.data.verified, true);

    // Delete key
    const delRes = await request("DELETE", "/api/ai/credentials/openrouter", {
      headers: { Cookie: cookie },
    });
    assert.strictEqual(delRes.status, 200);
    assert.strictEqual(delRes.body.data.configured, false);

    await User.deleteOne({ _id: user._id });
  });

  await t.test("Missing user key returns AI_KEY_REQUIRED for chat while OCR extraction still works", async () => {
    const ts = Date.now();
    const user = await User.create({
      name: "No Key User",
      email: `nokey_${ts}@example.com`,
      password: "password123",
    });
    const cookie = makeCookie(user._id);

    const chatRes = await request("POST", "/api/ai/chat", {
      headers: { Cookie: cookie },
      body: { message: "Summarize my warranty" },
    });
    assert.strictEqual(chatRes.status, 403);
    assert.strictEqual(chatRes.body.error.code, "AI_KEY_REQUIRED");

    // Local OCR / extraction still works without an OpenRouter key
    const boundary = "----ByokBoundary" + Math.random().toString(16).slice(2);
    const pdfBytes = Buffer.from("%PDF-1.4\n%%EOF\n");
    const rawBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.pdf"\r\nContent-Type: application/pdf\r\n\r\n`
      ),
      pdfBytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const extractRes = await request("POST", "/api/ai/extract", {
      headers: {
        Cookie: cookie,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
      },
      rawBody,
    });
    assert.strictEqual(extractRes.status, 200);
    assert.strictEqual(extractRes.body.data.success, true);

    await User.deleteOne({ _id: user._id });
  });

  await t.test("Concurrent users use strictly their own OpenRouter keys without crossing", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice BYOK",
      email: `alice_byok_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob BYOK",
      email: `bob_byok_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    await request("PUT", "/api/ai/credentials/openrouter", {
      headers: { Cookie: aliceCookie },
      body: { apiKey: "sk-or-v1-alice-key-AAAA" },
    });
    await request("PUT", "/api/ai/credentials/openrouter", {
      headers: { Cookie: bobCookie },
      body: { apiKey: "sk-or-v1-bob-key-BBBB" },
    });

    const [aliceChat, bobChat] = await Promise.all([
      request("POST", "/api/ai/chat", {
        headers: { Cookie: aliceCookie },
        body: { message: "Alice question" },
      }),
      request("POST", "/api/ai/chat", {
        headers: { Cookie: bobCookie },
        body: { message: "Bob question" },
      }),
    ]);

    assert.strictEqual(aliceChat.status, 200);
    assert.strictEqual(bobChat.status, 200);
    assert.match(aliceChat.body.data.reply, /AAAA/);
    assert.match(bobChat.body.data.reply, /BBBB/);

    await UserAiCredential.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });
});
