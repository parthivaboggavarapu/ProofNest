const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");
const mongoose = require("mongoose");
const cookieSignature = require("cookie-signature");
const { Store } = require("express-session");
const createApp = require("../app");
const { User, Product, Document, Repair, UserAiCredential } = require("../models");
const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");
const { AiServiceClient } = require("../services/aiClient");
const { validateUploadedFile } = require("../utils/fileValidation");
const { encryptSecret } = require("../utils/encryption");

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

const config = {
  NODE_ENV: "test",
  PORT: 4003,
  MONGO_URI: process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/proofnest_test",
  FRONTEND_URL: "http://localhost:5173",
  SESSION_SECRET: "api-integration-test-secret-0123456789",
  TRUST_PROXY: 0,
  APP_TIMEZONE: "Asia/Kolkata",
  AI_SERVICE_URL: "http://127.0.0.1:8000",
  AI_SERVICE_API_KEY: "test-ai-key",
  AI_SERVICE_TIMEOUT_MS: 5000,
  USER_AI_KEY_ENCRYPTION_KEY:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

const buildMultipartBody = ({ fieldName = "file", filename, contentType, buffer, fields = {} }) => {
  const boundary = "----ProofNestBoundary" + Math.random().toString(16).slice(2);
  const parts = [];

  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`
      )
    );
  }

  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`
    )
  );
  parts.push(buffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  return {
    boundary,
    body: Buffer.concat(parts),
  };
};

test("Backend Product, Document/GridFS, Repair, and AI APIs", async (t) => {
  let dbConnected = false;
  let sessionStore;
  let app;
  let server;
  let port;
  let lastAiChatPayload = null;
  let aiShouldFail = false;

  const mockAiClient = {
    extractDocument: async ({ filename }) => {
      if (aiShouldFail) {
        const err = new Error("AI service is temporarily unavailable");
        err.statusCode = 503;
        throw err;
      }
      return {
        success: true,
        document_type: "INVOICE",
        confidence: 0.92,
        full_text: `Extracted text from ${filename}`,
        extracted_data: { merchant: "Acme Store", purchase_amount: 499 },
        warnings: [],
        errors: [],
      };
    },
    classifyDocument: async ({ text }) => ({
      success: true,
      document_type: text && text.includes("INVOICE") ? "INVOICE" : "OTHER",
      confidence: 0.9,
    }),
    validateData: async ({ documentType, data }) => ({
      success: true,
      is_valid: true,
      document_type: documentType,
      validated_data: data,
    }),
    chat: async (payload) => {
      lastAiChatPayload = payload;
      return {
        success: true,
        reply: "Grounded reply",
        sources: ["document"],
        confidence: 0.95,
        is_grounded: true,
      };
    },
    generateEmbeddings: async () => {
      const AppError = require("../utils/AppError");
      throw new AppError("Embeddings are disabled", 503, "AI_FEATURE_UNAVAILABLE");
    },
    searchSimilar: async () => {
      const AppError = require("../utils/AppError");
      throw new AppError("Embeddings are disabled", 503, "AI_FEATURE_UNAVAILABLE");
    },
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
            const buf = Buffer.concat(chunks);
            let json = null;
            try {
              json = JSON.parse(buf.toString("utf8"));
            } catch {
              json = null;
            }
            resolve({ status: res.statusCode, headers: res.headers, body: json, raw: buf });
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
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
      port = server.address().port;
      resolve();
    }));
  });

  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (dbConnected) await disconnectDB();
  });

  await t.test("fileValidation rejects spoofed extensions, bad magic bytes, and >10MB", () => {
    const spoofed = validateUploadedFile({
      originalname: "invoice.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]),
    });
    assert.strictEqual(spoofed.valid, false);

    const tooBig = validateUploadedFile({
      originalname: "big.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x25),
    });
    assert.strictEqual(tooBig.valid, false);

    const validPdf = validateUploadedFile({
      originalname: "../../etc/passwd/receipt.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%test\n"),
    });
    assert.strictEqual(validPdf.valid, true);
    assert.strictEqual(validPdf.sanitizedName, "receipt.pdf");
    assert.strictEqual(validPdf.detectedMime, "application/pdf");
  });

  await t.test("Product CRUD, search, filter, warranty details, and ownership isolation", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice Prod",
      email: `alice_prod_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob Prod",
      email: `bob_prod_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    await UserAiCredential.create([
      {
        user: alice._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-alice-api-test-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "1111",
      },
      {
        user: bob._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-bob-api-test-2222", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "2222",
      },
    ]);

    // Create product
    const createRes = await request("POST", "/api/products", {
      headers: { Cookie: aliceCookie },
      body: {
        name: "ThinkPad X1 Carbon",
        brand: "Lenovo",
        category: "Laptops",
        purchaseDate: "2026-01-01",
        warrantyExpiry: "2027-01-01",
        purchasePrice: 1500,
      },
    });
    assert.strictEqual(createRes.status, 201);
    const productId = createRes.body.data.product._id;

    // List + search + filter
    const searchRes = await request("GET", "/api/products?search=ThinkPad&category=Laptops", {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(searchRes.status, 200);
    assert.strictEqual(searchRes.body.data.products.length, 1);

    // Bob cannot read, update, or delete Alice's product
    const bobGet = await request("GET", `/api/products/${productId}`, {
      headers: { Cookie: bobCookie },
    });
    assert.strictEqual(bobGet.status, 404);

    const bobPatch = await request("PATCH", `/api/products/${productId}`, {
      headers: { Cookie: bobCookie },
      body: { name: "Hacked" },
    });
    assert.strictEqual(bobPatch.status, 404);

    // Warranty details
    const warrantyRes = await request("GET", `/api/products/${productId}/warranty`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(warrantyRes.status, 200);
    assert.strictEqual(warrantyRes.body.data.warranty.hasWarranty, true);
    assert.strictEqual(warrantyRes.body.data.warranty.timezone, "Asia/Kolkata");

    // Delete
    const delRes = await request("DELETE", `/api/products/${productId}`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(delRes.status, 200);

    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("Document GridFS upload, download, ownership, and delete", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice Doc",
      email: `alice_doc_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob Doc",
      email: `bob_doc_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    await UserAiCredential.create([
      {
        user: alice._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-alice-api-test-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "1111",
      },
      {
        user: bob._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-bob-api-test-2222", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "2222",
      },
    ]);

    const product = await Product.create({
      user: alice._id,
      name: "Sony WH-1000XM5",
      category: "Audio",
    });

    const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
    const mp = buildMultipartBody({
      filename: "warranty_card.pdf",
      contentType: "application/pdf",
      buffer: pdfBytes,
      fields: {
        title: "Sony Warranty",
        type: "warranty",
        productId: product._id.toString(),
      },
    });

    const uploadRes = await request("POST", "/api/documents", {
      headers: {
        Cookie: aliceCookie,
        "Content-Type": `multipart/form-data; boundary=${mp.boundary}`,
      },
      rawBody: mp.body,
    });
    assert.strictEqual(uploadRes.status, 201);
    const docId = uploadRes.body.data.document._id;
    assert.ok(uploadRes.body.data.document.gridfsFileId);

    // Download by Alice succeeds and matches bytes
    const dlRes = await request("GET", `/api/documents/${docId}/download`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(dlRes.status, 200);
    assert.strictEqual(dlRes.headers["content-type"], "application/pdf");
    assert.deepStrictEqual(dlRes.raw, pdfBytes);

    // Download by Bob is denied
    const bobDl = await request("GET", `/api/documents/${docId}/download`, {
      headers: { Cookie: bobCookie },
    });
    assert.strictEqual(bobDl.status, 404);

    // Delete by Alice cleans up document & GridFS
    const delRes = await request("DELETE", `/api/documents/${docId}`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(delRes.status, 200);

    await Product.deleteOne({ _id: product._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("Document upload without product -> extract persists full_text -> PATCH associates product", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice OCR Flow",
      email: `alice_ocr_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);

    const pdfBytes = Buffer.from("%PDF-1.4\n%%EOF\n");
    const mp = buildMultipartBody({
      filename: "pending_invoice.pdf",
      contentType: "application/pdf",
      buffer: pdfBytes,
      fields: { title: "pending_invoice.pdf", type: "invoice" },
    });

    const uploadRes = await request("POST", "/api/documents", {
      headers: {
        Cookie: aliceCookie,
        "Content-Type": `multipart/form-data; boundary=${mp.boundary}`,
      },
      rawBody: mp.body,
    });
    assert.strictEqual(uploadRes.status, 201);
    const docId = uploadRes.body.data.document._id;

    const extractRes = await request("POST", "/api/ai/extract", {
      headers: { Cookie: aliceCookie },
      body: { documentId: docId },
    });
    assert.strictEqual(extractRes.status, 200);
    assert.strictEqual(extractRes.body.data.full_text, "Extracted text from pending_invoice.pdf");

    const updatedDoc = await Document.findById(docId);
    assert.strictEqual(updatedDoc.extractedText, "Extracted text from pending_invoice.pdf");
    assert.strictEqual(updatedDoc.extractedData.merchant, "Acme Store");

    const product = await Product.create({
      user: alice._id,
      name: "Associated Laptop",
      category: "Electronics",
    });

    const patchRes = await request("PATCH", `/api/documents/${docId}`, {
      headers: { Cookie: aliceCookie },
      body: { productId: product._id.toString(), title: "Associated Laptop Invoice" },
    });
    assert.strictEqual(patchRes.status, 200);
    assert.strictEqual(patchRes.body.data.document.product.toString(), product._id.toString());

    await request("DELETE", `/api/documents/${docId}`, { headers: { Cookie: aliceCookie } });
    await Product.deleteOne({ _id: product._id });
    await User.deleteOne({ _id: alice._id });
  });

  await t.test("Repair CRUD and product ownership enforcement", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice Repair",
      email: `alice_rep_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob Repair",
      email: `bob_rep_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    await UserAiCredential.create([
      {
        user: alice._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-alice-api-test-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "1111",
      },
      {
        user: bob._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-bob-api-test-2222", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "2222",
      },
    ]);

    const aliceProduct = await Product.create({
      user: alice._id,
      name: "OLED TV",
      category: "Electronics",
    });

    // Bob cannot create a repair on Alice's product
    const bobCreate = await request("POST", "/api/repairs", {
      headers: { Cookie: bobCookie },
      body: { productId: aliceProduct._id.toString(), issue: "Screen flicker" },
    });
    assert.strictEqual(bobCreate.status, 404);

    // Alice creates, updates, lists, and deletes repair
    const createRes = await request("POST", "/api/repairs", {
      headers: { Cookie: aliceCookie },
      body: { productId: aliceProduct._id.toString(), issue: "HDMI port loose", repairCost: 50 },
    });
    assert.strictEqual(createRes.status, 201);
    const repairId = createRes.body.data.repair._id;

    const patchRes = await request("PATCH", `/api/repairs/${repairId}`, {
      headers: { Cookie: aliceCookie },
      body: { status: "completed" },
    });
    assert.strictEqual(patchRes.status, 200);
    assert.strictEqual(patchRes.body.data.repair.status, "completed");

    const delRes = await request("DELETE", `/api/repairs/${repairId}`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(delRes.status, 200);

    await Product.deleteOne({ _id: aliceProduct._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("AI routes enforce auth, DB-grounded chat context, and 503 handling", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice AI",
      email: `alice_ai_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob AI",
      email: `bob_ai_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    await UserAiCredential.create([
      {
        user: alice._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-alice-api-test-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "1111",
      },
      {
        user: bob._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-bob-api-test-2222", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "2222",
      },
    ]);

    const aliceDoc = await Document.create({
      user: alice._id,
      title: "Alice Secret Invoice",
      type: "invoice",
      fileName: "secret.pdf",
      extractedText: "Secret serial SN-9999",
    });

    // Unauthenticated rejected
    const unauth = await request("POST", "/api/ai/classify", {
      body: { text: "INVOICE #1" },
    });
    assert.strictEqual(unauth.status, 401);

    // Bob cannot chat against Alice's document
    const bobChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: bobCookie },
      body: {
        message: "What is the serial number?",
        documentId: aliceDoc._id.toString(),
        document_context: { injected: "spoofed context" },
      },
    });
    assert.strictEqual(bobChat.status, 404);

    // Alice's chat uses DB-grounded context and ignores spoofed client document_context
    const aliceChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: {
        message: "What is the serial number?",
        documentId: aliceDoc._id.toString(),
        document_context: { injected: "spoofed context" },
      },
    });
    assert.strictEqual(aliceChat.status, 200);
    assert.strictEqual(lastAiChatPayload.documentContext.title, "Alice Secret Invoice");
    assert.strictEqual(lastAiChatPayload.documentContext.injected, undefined);

    // Embeddings disabled returns 503
    const embRes = await request("POST", "/api/ai/embeddings", {
      headers: { Cookie: aliceCookie },
      body: { texts: ["hello"] },
    });
    assert.strictEqual(embRes.status, 503);

    await UserAiCredential.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await Document.deleteOne({ _id: aliceDoc._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("AiServiceClient sends X-API-Key and enforces HTTPS in production", async () => {
    const prodInsecure = new AiServiceClient({
      baseUrl: "http://ai.example.com",
      apiKey: "secret",
      environment: "production",
    });
    await assert.rejects(() => prodInsecure.classifyDocument({ text: "hello" }), /HTTPS/i);

    let capturedHeaders = null;
    const client = new AiServiceClient({
      baseUrl: "https://ai.example.com",
      apiKey: "my-secret-key",
      environment: "production",
      fetchImpl: async (_url, opts) => {
        capturedHeaders = opts.headers;
        return new Response(JSON.stringify({ success: true, document_type: "INVOICE" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });

    const res = await client.classifyDocument({ text: "INVOICE" });
    assert.strictEqual(res.success, true);
    assert.strictEqual(capturedHeaders["X-API-Key"], "my-secret-key");

    // Timeout produces 504 AI_SERVICE_TIMEOUT and errorHandler preserves it in production
    const timeoutClient = new AiServiceClient({
      baseUrl: "https://ai.example.com",
      apiKey: "my-secret-key",
      environment: "production",
      timeoutMs: 1000,
      fetchImpl: async () => {
        const err = new Error("The operation was aborted");
        err.name = "AbortError";
        throw err;
      },
    });
    let caught = null;
    try {
      await timeoutClient.extractDocument({
        buffer: Buffer.from("%PDF-1.4\n"),
        filename: "slow.pdf",
        mimeType: "application/pdf",
      });
    } catch (e) {
      caught = e;
    }
    assert.ok(caught);
    assert.strictEqual(caught.statusCode, 504);
    assert.strictEqual(caught.code, "AI_SERVICE_TIMEOUT");

    const errorHandler = require("../middleware/errorHandler");
    const mockRes = {
      status(c) {
        this.statusCode = c;
        return this;
      },
      json(b) {
        this.body = b;
        return this;
      },
    };
    errorHandler(caught, { app: { locals: { environment: "production" } } }, mockRes, () => {});
    assert.strictEqual(mockRes.statusCode, 504);
    assert.strictEqual(mockRes.body.error.code, "AI_SERVICE_TIMEOUT");
    assert.strictEqual(mockRes.body.error.message, "AI service request timed out");

    // Transient 502/503 cold-start wake-up retries once and succeeds
    let wakeAttempts = 0;
    const wakeRetryClient = new AiServiceClient({
      baseUrl: "https://ai.example.com",
      apiKey: "my-secret-key",
      environment: "production",
      timeoutMs: 10000,
      fetchImpl: async () => {
        wakeAttempts += 1;
        if (wakeAttempts === 1) {
          return {
            ok: false,
            status: 503,
            text: async () => JSON.stringify({ detail: "Service waking up" }),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ success: true, full_text: "Invoice #123" }),
        };
      },
    });
    const wakeRes = await wakeRetryClient.extractDocument({
      buffer: Buffer.from("%PDF-1.4\n"),
      filename: "wake.pdf",
      mimeType: "application/pdf",
    });
    assert.strictEqual(wakeAttempts, 2);
    assert.strictEqual(wakeRes.success, true);
  });

  await t.test("AI chat loads all saved user products with warranty summary and respects ENABLE_OCR=false", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice Portfolio",
      email: `alice_portfolio_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob Portfolio",
      email: `bob_portfolio_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);

    const bobCookie = makeCookie(bob._id);
    await UserAiCredential.create([
      {
        user: alice._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-alice-portfolio-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "1111",
      },
      {
        user: bob._id,
        provider: "openrouter",
        ...encryptSecret("sk-or-v1-bob-portfolio-2222", config.USER_AI_KEY_ENCRYPTION_KEY),
        lastFour: "2222",
      },
    ]);

    // 1. User with 0 products gets empty portfolio summary
    const emptyChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: { message: "Summarize my saved products" },
    });
    assert.strictEqual(emptyChat.status, 200);
    assert.deepStrictEqual(lastAiChatPayload.documentContext.products, []);
    assert.strictEqual(lastAiChatPayload.documentContext.summary.totalProducts, 0);

    // 2. Create manual products for Alice and an isolated product for Bob
    const soonDate = new Date(Date.now() + 10 * 86400000);
    const activeDate = new Date(Date.now() + 120 * 86400000);
    const expiredDate = new Date(Date.now() - 10 * 86400000);

    const p1Res = await request("POST", "/api/products", {
      headers: { Cookie: aliceCookie },
      body: {
        name: "Sony Headphones",
        brand: "Sony",
        category: "Audio",
        purchaseDate: "2025-01-10",
        purchasePrice: 12000,
        warrantyExpiry: soonDate.toISOString(),
      },
    });
    assert.strictEqual(p1Res.status, 201);

    const p2Res = await request("POST", "/api/products", {
      headers: { Cookie: aliceCookie },
      body: {
        name: "LG Monitor",
        brand: "LG",
        category: "Electronics",
        purchaseDate: "2025-02-01",
        purchasePrice: 25000,
        warrantyExpiry: activeDate.toISOString(),
      },
    });
    assert.strictEqual(p2Res.status, 201);

    await Product.create({
      user: bob._id,
      name: "Bob Private Laptop",
      brand: "Apple",
      category: "Laptops",
      purchasePrice: 99000,
      warrantyExpiry: expiredDate,
    });

    const portfolioChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: { message: "Which warranties are expiring soon?" },
    });
    assert.strictEqual(portfolioChat.status, 200);
    const ctx = lastAiChatPayload.documentContext;
    assert.strictEqual(ctx.products.length, 2);
    assert.ok(ctx.products.every((p) => p.name !== "Bob Private Laptop"));
    assert.strictEqual(ctx.summary.totalProducts, 2);
    assert.strictEqual(ctx.summary.totalPurchaseValue, 37000);
    assert.strictEqual(ctx.summary.activeWarrantiesCount, 2);
    assert.strictEqual(ctx.summary.expiringSoonCount, 1);
    assert.strictEqual(ctx.summary.closestUpcomingExpiry.productName, "Sony Headphones");

    // 3. Updating a product reflects immediately in subsequent chat context
    await request("PATCH", `/api/products/${p2Res.body.data.product._id}`, {
      headers: { Cookie: aliceCookie },
      body: { purchasePrice: 30000 },
    });
    const updatedChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: { message: "What is my total spending?" },
    });
    assert.strictEqual(updatedChat.status, 200);
    assert.strictEqual(lastAiChatPayload.documentContext.summary.totalPurchaseValue, 42000);

    // 3b. Bob cannot access Alice's products via chat (neither portfolio nor explicit productId)
    const bobCrossRes = await request("POST", "/api/ai/chat", {
      headers: { Cookie: bobCookie },
      body: {
        message: "What is Alice's product?",
        productId: p1Res.body.data.product._id,
      },
    });
    assert.strictEqual(bobCrossRes.status, 404);

    const bobPortfolioChat = await request("POST", "/api/ai/chat", {
      headers: { Cookie: bobCookie },
      body: { message: "Summarize my products" },
    });
    assert.strictEqual(bobPortfolioChat.status, 200);
    assert.strictEqual(lastAiChatPayload.documentContext.products.length, 1);
    assert.strictEqual(lastAiChatPayload.documentContext.products[0].name, "Bob Private Laptop");

    // 4. Portfolio context with >100 products computes complete summary & flags truncation
    const {
      createAiController,
      buildUserProductPortfolioContext,
    } = require("../controllers/aiController");
    const manyProducts = Array.from({ length: 105 }, (_, i) => ({
      _id: `id_${i}`,
      name: `Product ${i}`,
      purchasePrice: 100,
    }));
    const mockProductModel = {
      find: () => ({
        select: () => ({
          sort: () => ({
            lean: async () => manyProducts,
          }),
        }),
      }),
    };
    const largePortfolio = await buildUserProductPortfolioContext(mockProductModel, "user_105", null);
    assert.strictEqual(largePortfolio.products.length, 100);
    assert.strictEqual(largePortfolio.summary.totalProducts, 105);
    assert.strictEqual(largePortfolio.summary.includedProductsCount, 100);
    assert.strictEqual(largePortfolio.summary.productsTruncated, true);
    assert.strictEqual(largePortfolio.summary.totalPurchaseValue, 10500);

    // 5. ENABLE_OCR defaults to true in development/production and blocks extractDocument when explicitly disabled
    const { validateEnv } = require("../config/env");
    const devEnv = validateEnv({
      NODE_ENV: "development",
      PORT: "5000",
      MONGO_URI: "mongodb://127.0.0.1:27017/proofnest",
      FRONTEND_URL: "http://localhost:5173",
      SESSION_SECRET: "a".repeat(32),
    });
    assert.strictEqual(devEnv.ENABLE_OCR, true);

    const disabledEnv = validateEnv({
      NODE_ENV: "development",
      PORT: "5000",
      MONGO_URI: "mongodb://127.0.0.1:27017/proofnest",
      FRONTEND_URL: "http://localhost:5173",
      SESSION_SECRET: "a".repeat(32),
      ENABLE_OCR: "false",
    });
    assert.strictEqual(disabledEnv.ENABLE_OCR, false);

    let aiClientCalled = false;
    const disabledOcrController = createAiController({
      aiClient: {
        extractDocument: async () => {
          aiClientCalled = true;
          return { success: true };
        },
      },
      ocrEnabled: false,
    });
    let nextErr = null;
    await disabledOcrController.extractDocument(
      { session: { userId: alice._id.toString() }, body: {} },
      {},
      (err) => {
        nextErr = err;
      }
    );
    assert.strictEqual(aiClientCalled, false);
    assert.ok(nextErr);
    assert.strictEqual(nextErr.statusCode, 503);
    assert.strictEqual(nextErr.code, "OCR_DISABLED");

    await Product.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await UserAiCredential.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("Hybrid RAG retrieval aggregates Dell Laptop + Samsung Refrigerator, repairs, and documents with user isolation", async () => {
    const ts = Date.now();
    const alice = await User.create({
      name: "Alice RAG",
      email: `alice_rag_${ts}@example.com`,
      password: "password123",
    });
    const bob = await User.create({
      name: "Bob RAG",
      email: `bob_rag_${ts}@example.com`,
      password: "password123",
    });
    const aliceCookie = makeCookie(alice._id);

    await UserAiCredential.create({
      user: alice._id,
      provider: "openrouter",
      ...encryptSecret("sk-or-v1-alice-rag-test-1111", config.USER_AI_KEY_ENCRYPTION_KEY),
      lastFour: "1111",
    });

    const laptop = await Product.create({
      user: alice._id,
      name: "Dell Laptop",
      brand: "Dell",
      category: "Electronics",
      purchaseDate: new Date("2025-11-01"),
      purchasePrice: 75000,
      warrantyExpiry: new Date(Date.now() + 180 * 86400000),
    });
    const fridge = await Product.create({
      user: alice._id,
      name: "Samsung Refrigerator",
      brand: "Samsung",
      category: "Home Appliances",
      purchaseDate: new Date("2025-12-01"),
      purchasePrice: 50000,
      warrantyExpiry: new Date(Date.now() + 10 * 86400000),
    });
    const bobProduct = await Product.create({
      user: bob._id,
      name: "Bob Secret TV",
      brand: "Sony",
      category: "Electronics",
      purchasePrice: 95000,
    });

    await Repair.create([
      {
        user: alice._id,
        product: laptop._id,
        issue: "Keyboard key replacement",
        repairCost: 2500,
        repairDate: new Date("2026-01-10"),
        status: "completed",
      },
      {
        user: alice._id,
        product: fridge._id,
        issue: "Door seal alignment",
        repairCost: 1500,
        repairDate: new Date("2026-02-15"),
        status: "completed",
      },
      {
        user: bob._id,
        product: bobProduct._id,
        issue: "Bob Secret Repair",
        repairCost: 9999,
      },
    ]);

    await Document.create([
      {
        user: alice._id,
        product: fridge._id,
        title: "Samsung Refrigerator Invoice",
        type: "invoice",
        fileName: "fridge-invoice.pdf",
        extractedText: "",
      },
      {
        user: bob._id,
        product: bobProduct._id,
        title: "Bob Secret Invoice",
        type: "invoice",
        fileName: "bob.pdf",
        extractedText: "Secret Bob text",
      },
    ]);

    const res = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: { message: "What is the total amount spent on repairs?" },
    });
    assert.strictEqual(res.status, 200);

    const ctx = lastAiChatPayload.documentContext;
    assert.strictEqual(ctx.summary.totalProducts, 2);
    assert.strictEqual(ctx.summary.totalPurchaseValue, 125000);
    assert.strictEqual(ctx.summary.totalRepairCost, 4000);
    assert.strictEqual(ctx.summary.totalRepairsCount, 2);
    assert.strictEqual(ctx.summary.mostExpensiveProduct.name, "Dell Laptop");
    assert.strictEqual(ctx.summary.closestUpcomingExpiry.productName, "Samsung Refrigerator");
    assert.strictEqual(ctx.summary.latestRepair.issue, "Door seal alignment");
    assert.strictEqual(ctx.documents.length, 1);
    assert.strictEqual(ctx.documents[0].title, "Samsung Refrigerator Invoice");
    assert.strictEqual(ctx.documents[0].hasSearchableText, false);
    assert.ok(ctx.products.every((p) => p.name !== "Bob Secret TV"));
    assert.ok(ctx.repairs.every((r) => r.issue !== "Bob Secret Repair"));
    assert.ok(Array.isArray(ctx.retrievalSources) && ctx.retrievalSources.length > 0);

    // Focused productId scopes products/repairs and classifies "total amount in repair's" as PRODUCT_REPAIR_HISTORY
    const focusedRes = await request("POST", "/api/ai/chat", {
      headers: { Cookie: aliceCookie },
      body: {
        message: "total amount in repair's",
        productId: fridge._id.toString(),
      },
    });
    assert.strictEqual(focusedRes.status, 200);
    const focusedCtx = lastAiChatPayload.documentContext;
    assert.strictEqual(focusedCtx.focusedProductId, fridge._id.toString());
    assert.strictEqual(focusedCtx.queryAnalysis.primaryIntent, "PRODUCT_REPAIR_HISTORY");
    assert.strictEqual(focusedCtx.products.length, 1);
    assert.strictEqual(focusedCtx.products[0].name, "Samsung Refrigerator");
    assert.strictEqual(focusedCtx.repairs.length, 1);
    assert.strictEqual(focusedCtx.repairs[0].repairCost, 1500);

    await Document.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await Repair.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await Product.deleteMany({ user: { $in: [alice._id, bob._id] } });
    await UserAiCredential.deleteMany({ user: alice._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("Repair creation from document enforces ownership and prevents duplicate repairs", async () => {
    const alice = await User.create({
      name: "Repair Dup Alice",
      email: `rep_dup_alice_${Date.now()}@example.com`,
      password: "Password#123456",
    });
    const bob = await User.create({
      name: "Repair Dup Bob",
      email: `rep_dup_bob_${Date.now()}@example.com`,
      password: "Password#123456",
    });
    const aliceCookie = makeCookie(alice._id);
    const bobCookie = makeCookie(bob._id);

    const prod = await Product.create({
      user: alice._id,
      name: "Haier AC",
      category: "Home Appliances",
    });
    const doc = await Document.create({
      user: alice._id,
      title: "Service Receipt",
      type: "repair",
      fileName: "service.pdf",
    });

    const bobAttempt = await request("POST", "/api/repairs", {
      headers: { Cookie: bobCookie },
      body: { productId: prod._id.toString(), documentId: doc._id.toString(), issue: "Bypass" },
    });
    assert.strictEqual(bobAttempt.status, 404);

    const first = await request("POST", "/api/repairs", {
      headers: { Cookie: aliceCookie },
      body: {
        productId: prod._id.toString(),
        documentId: doc._id.toString(),
        issue: "Gas refill",
        repairCost: 1500,
      },
    });
    assert.strictEqual(first.status, 201);

    const dup = await request("POST", "/api/repairs", {
      headers: { Cookie: aliceCookie },
      body: {
        productId: prod._id.toString(),
        documentId: doc._id.toString(),
        issue: "Gas refill",
        repairCost: 1500,
      },
    });
    assert.strictEqual(dup.status, 409);
    assert.strictEqual(dup.body.error.code, "DUPLICATE_REPAIR");

    await Repair.deleteMany({ user: alice._id });
    await Document.deleteMany({ user: alice._id });
    await Product.deleteMany({ user: alice._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });
});
