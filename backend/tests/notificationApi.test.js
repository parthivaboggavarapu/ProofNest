const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");
const mongoose = require("mongoose");
const cookieSignature = require("cookie-signature");
const { Store } = require("express-session");
const createApp = require("../app");
const { User, Product, Notification } = require("../models");
const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");

class TestSessionStore extends Store {
  constructor() {
    super();
    this.sessions = new Map();
  }

  get(sessionId, callback) {
    const data = this.sessions.get(sessionId);
    callback(null, data ? JSON.parse(data) : null);
  }

  set(sessionId, sessionData, callback) {
    this.sessions.set(sessionId, JSON.stringify(sessionData));
    if (callback) callback(null);
  }

  destroy(sessionId, callback) {
    this.sessions.delete(sessionId);
    if (callback) callback(null);
  }
}

const config = {
  NODE_ENV: "test",
  PORT: 4002,
  MONGO_URI: process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/proofnest_test",
  FRONTEND_URL: "http://localhost:5173",
  SESSION_SECRET: "notification-test-session-secret-0123456789",
  TRUST_PROXY: 0,
};

test("Notification REST API - Endpoints & Multi-Tenant Security", async (t) => {
  let dbConnected = false;
  let sessionStore;
  let app;
  let server;
  let serverPort;

  const request = (method, path, { headers = {}, body = null } = {}) =>
    new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : null;
      const reqHeaders = {
        Origin: "http://localhost:5173",
        ...headers,
      };
      if (payload) {
        reqHeaders["Content-Type"] = "application/json";
        reqHeaders["Content-Length"] = Buffer.byteLength(payload);
      }

      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: serverPort,
          method,
          path,
          headers: reqHeaders,
        },
        (res) => {
          let data = "";
          res.on("data", (chunk) => { data += chunk; });
          res.on("end", () => {
            let json = null;
            try { json = JSON.parse(data); } catch { json = data; }
            resolve({ status: res.statusCode, headers: res.headers, body: json });
          });
        }
      );

      req.on("error", reject);
      if (payload) req.write(payload);
      req.end();
    });

  t.before(async () => {
    await connectDB(config.MONGO_URI);
    dbConnected = true;

    sessionStore = new TestSessionStore();
    app = createApp(config, {
      sessionStoreFactory: () => sessionStore,
    });

    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        serverPort = server.address().port;
        resolve();
      });
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (dbConnected) {
      await disconnectDB();
    }
  });

  const createAuthenticatedSession = (userId) => {
    const sid = "test-session-" + Math.random().toString(36).slice(2);
    sessionStore.set(sid, {
      cookie: { maxAge: 86400000, httpOnly: true },
      userId: userId.toString(),
    });
    const signed = "s:" + cookieSignature.sign(sid, config.SESSION_SECRET);
    return `proofnest.sid=${encodeURIComponent(signed)}`;
  };

  await t.test("rejects unauthenticated requests with 401 UNAUTHENTICATED", async () => {
    const res = await request("GET", "/api/notifications");
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.error.code, "UNAUTHENTICATED");
  });

  await t.test("returns paginated notifications and unread-count for authenticated user", async () => {
    const timestamp = Date.now();
    const alice = await User.create({
      name: "Alice Notification",
      email: `alice_notif_${timestamp}@example.com`,
      password: "password123",
    });

    const cookieHeader = createAuthenticatedSession(alice._id);

    const product = await Product.create({
      user: alice._id,
      name: "Kindle Paperwhite",
      category: "E-Readers",
      warrantyExpiry: new Date(Date.now() + 3 * 24 * 3600 * 1000),
    });

    const notif1 = await Notification.create({
      user: alice._id,
      product: product._id,
      title: "Warranty Expires in 3 Days",
      message: "Please review your warranty.",
      warrantyExpiry: product.warrantyExpiry,
      milestone: "3_days",
      isRead: false,
      idempotencyKey: `notif_test_${timestamp}_1`,
    });

    const notif2 = await Notification.create({
      user: alice._id,
      product: product._id,
      title: "Warranty Expires in 7 Days",
      message: "Early notice.",
      warrantyExpiry: product.warrantyExpiry,
      milestone: "7_days",
      isRead: true, // Already read
      idempotencyKey: `notif_test_${timestamp}_2`,
    });

    // Test GET /api/notifications
    const listRes = await request("GET", "/api/notifications", {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(listRes.status, 200);
    assert.strictEqual(listRes.body.data.notifications.length, 2);
    assert.strictEqual(listRes.body.data.pagination.total, 2);

    // Test GET /api/notifications?unreadOnly=true
    const unreadRes = await request("GET", "/api/notifications?unreadOnly=true", {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(unreadRes.status, 200);
    assert.strictEqual(unreadRes.body.data.notifications.length, 1);
    assert.strictEqual(unreadRes.body.data.notifications[0]._id.toString(), notif1._id.toString());

    // Test GET /api/notifications/unread-count
    const countRes = await request("GET", "/api/notifications/unread-count", {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(countRes.status, 200);
    assert.strictEqual(countRes.body.data.unreadCount, 1);

    // Cleanup
    await Notification.deleteMany({ user: alice._id });
    await Product.deleteOne({ _id: product._id });
    await User.deleteOne({ _id: alice._id });
  });

  await t.test("PATCH /api/notifications/:id/read marks notification as read and enforces multi-tenant ownership", async () => {
    const timestamp = Date.now();
    const alice = await User.create({
      name: "Alice Owner",
      email: `alice_owner_${timestamp}@example.com`,
      password: "password123",
    });

    const bob = await User.create({
      name: "Bob Intruder",
      email: `bob_intruder_${timestamp}@example.com`,
      password: "password123",
    });

    const aliceCookie = createAuthenticatedSession(alice._id);
    const bobCookie = createAuthenticatedSession(bob._id);

    const product = await Product.create({
      user: alice._id,
      name: "iPad Pro",
      category: "Tablets",
      warrantyExpiry: new Date(),
    });

    const aliceNotif = await Notification.create({
      user: alice._id,
      product: product._id,
      title: "Alice Notification",
      message: "Secret reminder",
      warrantyExpiry: new Date(),
      milestone: "1_day",
      isRead: false,
      idempotencyKey: `alice_notif_${timestamp}`,
    });

    // Bob attempts to mark Alice's notification as read -> Must return 404 NOT_FOUND (Tenant isolated!)
    const bobAttempt = await request("PATCH", `/api/notifications/${aliceNotif._id}/read`, {
      headers: { Cookie: bobCookie },
    });
    assert.strictEqual(bobAttempt.status, 404);
    assert.strictEqual(bobAttempt.body.error.code, "NOT_FOUND");

    // Alice marks her own notification as read -> Must succeed
    const aliceSuccess = await request("PATCH", `/api/notifications/${aliceNotif._id}/read`, {
      headers: { Cookie: aliceCookie },
    });
    assert.strictEqual(aliceSuccess.status, 200);
    assert.strictEqual(aliceSuccess.body.data.notification.isRead, true);

    // Cleanup
    await Notification.deleteOne({ _id: aliceNotif._id });
    await Product.deleteOne({ _id: product._id });
    await User.deleteMany({ _id: { $in: [alice._id, bob._id] } });
  });

  await t.test("PATCH /api/notifications/read-all marks all notifications for user as read", async () => {
    const timestamp = Date.now();
    const user = await User.create({
      name: "User Read All",
      email: `readall_${timestamp}@example.com`,
      password: "password123",
    });

    const cookie = createAuthenticatedSession(user._id);

    const product = await Product.create({
      user: user._id,
      name: "Smart Watch",
      category: "Wearables",
      warrantyExpiry: new Date(),
    });

    await Notification.create([
      {
        user: user._id,
        product: product._id,
        title: "Reminder 1",
        message: "Msg 1",
        warrantyExpiry: new Date(),
        milestone: "7_days",
        isRead: false,
        idempotencyKey: `all_${timestamp}_1`,
      },
      {
        user: user._id,
        product: product._id,
        title: "Reminder 2",
        message: "Msg 2",
        warrantyExpiry: new Date(),
        milestone: "3_days",
        isRead: false,
        idempotencyKey: `all_${timestamp}_2`,
      },
    ]);

    const res = await request("PATCH", "/api/notifications/read-all", {
      headers: { Cookie: cookie },
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.updatedCount, 2);

    const remainingUnread = await Notification.countDocuments({ user: user._id, isRead: false });
    assert.strictEqual(remainingUnread, 0);

    // Cleanup
    await Notification.deleteMany({ user: user._id });
    await Product.deleteOne({ _id: product._id });
    await User.deleteOne({ _id: user._id });
  });

  await t.test("PATCH /api/notifications/preferences toggles email preference", async () => {
    const timestamp = Date.now();
    const user = await User.create({
      name: "Pref User",
      email: `pref_${timestamp}@example.com`,
      password: "password123",
      emailNotificationsEnabled: true,
    });

    const cookie = createAuthenticatedSession(user._id);

    // Toggle to false
    const res = await request("PATCH", "/api/notifications/preferences", {
      headers: { Cookie: cookie },
      body: { emailNotificationsEnabled: false },
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.emailNotificationsEnabled, false);

    const updated = await User.findById(user._id);
    assert.strictEqual(updated.emailNotificationsEnabled, false);

    // Cleanup
    await User.deleteOne({ _id: user._id });
  });
});
