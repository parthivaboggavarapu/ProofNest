const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const { User, Product, Notification } = require("../models");
const WarrantyReminderService = require("../services/warrantyReminderService");
const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");

test("WarrantyReminderService - Logic & Execution Invariants", async (t) => {
  let dbConnected = false;

  t.before(async () => {
    // Connect to local MongoDB test database
    const testUri = process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/proofnest_test";
    await connectDB(testUri);
    dbConnected = true;
    await Notification.deleteMany({});
    await Product.deleteMany({});
  });

  t.beforeEach(async () => {
    await Notification.deleteMany({});
    await Product.deleteMany({});
  });

  t.after(async () => {
    if (dbConnected) {
      await Notification.deleteMany({});
      await Product.deleteMany({});
      await disconnectDB();
    }
  });

  await t.test("calculates accurate target calendar dates and timezone boundaries for Asia/Kolkata", () => {
    const service = new WarrantyReminderService();
    assert.strictEqual(service.getTimezone(), "Asia/Kolkata");

    const refDate = new Date("2026-12-01T10:00:00.000Z");
    const target3d = service.getTargetDateString(3, refDate, "Asia/Kolkata");
    assert.strictEqual(target3d, "2026-12-04");

    const target30d = service.getTargetDateString(30, refDate, "Asia/Kolkata");
    assert.strictEqual(target30d, "2026-12-31");

    const target0d = service.getTargetDateString(0, refDate, "Asia/Kolkata");
    assert.strictEqual(target0d, "2026-12-01");

    const { startOfDay, endOfDay } = service.getDayRangeInTimezone("2026-12-04", "Asia/Kolkata");
    // In IST (+5:30), start of Dec 4 is Dec 3, 18:30:00.000 UTC
    assert.strictEqual(startOfDay.toISOString(), "2026-12-03T18:30:00.000Z");
    assert.strictEqual(endOfDay.toISOString(), "2026-12-04T18:29:59.999Z");
  });

  await t.test("formats 3-day reminder content matching prompt specifications", () => {
    const service = new WarrantyReminderService();
    const product = { name: "MacBook Pro 16", warrantyExpiry: new Date("2026-12-04T12:00:00Z") };
    const content = service.formatReminderContent(product, "3_days", 3);

    assert.strictEqual(
      content.subject,
      "ProofNest Reminder: Your MacBook Pro 16 warranty expires in 3 days"
    );
    assert.ok(
      content.message.includes(
        "Your product warranty expires in 3 days. Please review your warranty details and contact the retailer or manufacturer if needed."
      )
    );
    assert.ok(content.htmlBody.includes("MacBook Pro 16"));
    assert.ok(content.textBody.includes("MacBook Pro 16"));
  });

  await t.test("processes 3-day milestone, sends email, and prevents duplicate processing", async () => {
    const timestamp = Date.now();
    const testUser = await User.create({
      name: "Reminder Test User",
      email: `reminder_user_${timestamp}@example.com`,
      password: "password123",
      emailNotificationsEnabled: true,
    });

    const service = new WarrantyReminderService();
    const targetDateStr = service.getTargetDateString(3, new Date(), "Asia/Kolkata");
    const { startOfDay } = service.getDayRangeInTimezone(targetDateStr, "Asia/Kolkata");
    const expiryDate = new Date(startOfDay.getTime() + 4 * 3600 * 1000); // 4 hours after IST start of day

    const testProduct = await Product.create({
      user: testUser._id,
      name: "Sony WH-1000XM5",
      category: "Audio",
      warrantyExpiry: expiryDate,
    });

    let emailsSent = [];
    const mockEmailService = {
      getConfig: () => ({ enabled: true, user: "proofnest@gmail.com", from: "ProofNest <proofnest@gmail.com>" }),
      sendEmail: async (options) => {
        emailsSent.push(options);
        return { messageId: `<mock-id-${Date.now()}@gmail.com>`, accepted: [options.to] };
      },
      sanitizeError: (err) => err.message,
    };

    const activeService = new WarrantyReminderService(mockEmailService);

    // Run 1: Should process and send exactly 1 email
    const summary1 = await activeService.processWarrantyReminders();
    assert.strictEqual(summary1.sent, 1);
    assert.strictEqual(emailsSent.length, 1);
    assert.strictEqual(emailsSent[0].to, testUser.email);
    assert.strictEqual(
      emailsSent[0].subject,
      "ProofNest Reminder: Your Sony WH-1000XM5 warranty expires in 3 days"
    );

    // Verify Notification record in database
    const notification = await Notification.findOne({
      product: testProduct._id,
      milestone: "3_days",
    });
    assert.ok(notification, "Notification record created in MongoDB");
    assert.strictEqual(notification.emailStatus, "sent");
    assert.strictEqual(notification.isRead, false);
    assert.strictEqual(notification.emailAttempts, 1);
    assert.ok(notification.sentAt instanceof Date);

    // Run 2: Running again on the same day must SKIP due to idempotencyKey
    const summary2 = await activeService.processWarrantyReminders();
    assert.strictEqual(summary2.sent, 0, "Second run must not send duplicate email");
    assert.strictEqual(emailsSent.length, 1, "Total emails sent remains strictly 1");
    assert.ok(
      summary2.details.some(
        (d) => d.productId.toString() === testProduct._id.toString() && d.status === "skipped"
      )
    );

    // Cleanup
    await Notification.deleteMany({ product: testProduct._id });
    await Product.deleteOne({ _id: testProduct._id });
    await User.deleteOne({ _id: testUser._id });
  });

  await t.test("respects user opt-out preference (emailNotificationsEnabled: false)", async () => {
    const timestamp = Date.now();
    const optedOutUser = await User.create({
      name: "Opted Out User",
      email: `optout_${timestamp}@example.com`,
      password: "password123",
      emailNotificationsEnabled: false, // Opted out!
    });

    const service = new WarrantyReminderService();
    const targetDateStr = service.getTargetDateString(7, new Date(), "Asia/Kolkata");
    const { startOfDay } = service.getDayRangeInTimezone(targetDateStr, "Asia/Kolkata");
    const expiryDate = new Date(startOfDay.getTime() + 2 * 3600 * 1000);

    const testProduct = await Product.create({
      user: optedOutUser._id,
      name: "iPad Air",
      category: "Tablets",
      warrantyExpiry: expiryDate,
    });

    let sendCalled = false;
    const mockEmailService = {
      getConfig: () => ({ enabled: true }),
      sendEmail: async () => { sendCalled = true; },
      sanitizeError: (err) => err.message,
    };

    const activeService = new WarrantyReminderService(mockEmailService);
    const summary = await activeService.processWarrantyReminders();

    assert.strictEqual(sendCalled, false, "Must not call sendEmail for opted-out user");

    const notification = await Notification.findOne({
      product: testProduct._id,
      milestone: "7_days",
    });
    assert.ok(notification, "In-app notification is still created");
    assert.strictEqual(notification.emailStatus, "skipped");
    assert.ok(notification.error.includes("opted out"));

    // Cleanup
    await Notification.deleteMany({ product: testProduct._id });
    await Product.deleteOne({ _id: testProduct._id });
    await User.deleteOne({ _id: optedOutUser._id });
  });

  await t.test("handles SMTP failures gracefully and records error in notification", async () => {
    const timestamp = Date.now();
    const testUser = await User.create({
      name: "Failure Test User",
      email: `failure_${timestamp}@example.com`,
      password: "password123",
      emailNotificationsEnabled: true,
    });

    const service = new WarrantyReminderService();
    const targetDateStr = service.getTargetDateString(1, new Date(), "Asia/Kolkata");
    const { startOfDay } = service.getDayRangeInTimezone(targetDateStr, "Asia/Kolkata");

    const testProduct = await Product.create({
      user: testUser._id,
      name: "Dell Monitor",
      category: "Displays",
      warrantyExpiry: new Date(startOfDay.getTime() + 1000),
    });

    const mockEmailService = {
      getConfig: () => ({ enabled: true }),
      sendEmail: async () => {
        const err = new Error("Connection timed out with secret_pass_1234");
        throw err;
      },
      sanitizeError: (err) => err.message.replace("secret_pass_1234", "***"),
    };

    const activeService = new WarrantyReminderService(mockEmailService);
    const summary = await activeService.processWarrantyReminders();

    assert.strictEqual(summary.failed, 1);

    const notification = await Notification.findOne({
      product: testProduct._id,
      milestone: "1_day",
    });
    assert.strictEqual(notification.emailStatus, "failed");
    assert.ok(!notification.error.includes("secret_pass_1234"), "No secret in error field");
    assert.ok(notification.error.includes("***"));

    // Cleanup
    await Notification.deleteMany({ product: testProduct._id });
    await Product.deleteOne({ _id: testProduct._id });
    await User.deleteOne({ _id: testUser._id });
  });

  await t.test("safely skips products without warrantyExpiry", async () => {
    const timestamp = Date.now();
    const testUser = await User.create({
      name: "No Expiry User",
      email: `noexpiry_${timestamp}@example.com`,
      password: "password123",
    });

    const testProduct = await Product.create({
      user: testUser._id,
      name: "Coffee Mug",
      category: "Kitchen",
      warrantyExpiry: null, // No warranty expiry
    });

    const mockEmailService = {
      getConfig: () => ({ enabled: true }),
      sendEmail: async () => {},
      sanitizeError: (err) => err.message,
    };

    const activeService = new WarrantyReminderService(mockEmailService);
    const summary = await activeService.processWarrantyReminders();

    const notification = await Notification.findOne({ product: testProduct._id });
    assert.strictEqual(notification, null, "No notification created for product without warranty");

    // Cleanup
    await Product.deleteOne({ _id: testProduct._id });
    await User.deleteOne({ _id: testUser._id });
  });
});
