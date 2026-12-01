const assert = require("node:assert/strict");
const test = require("node:test");
const WarrantyReminderService = require("../services/warrantyReminderService");
const { User, Product, Notification } = require("../models");
const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");

const TEST_MONGO_URI =
  process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/proofnest_test";

test("WarrantyReminderService - In-App Reminder Invariants", async (t) => {
  let dbConnected = false;

  t.before(async () => {
    await connectDB(TEST_MONGO_URI);
    dbConnected = true;
  });

  t.after(async () => {
    if (dbConnected) {
      await disconnectDB();
    }
  });

  await t.test(
    "calculates accurate target calendar dates and timezone boundaries for Asia/Kolkata",
    () => {
      const service = new WarrantyReminderService();
      const refDate = new Date("2026-06-01T19:00:00.000Z"); // 2026-06-02 00:30 IST

      const target3d = service.getTargetDateString(3, refDate, "Asia/Kolkata");
      assert.strictEqual(target3d, "2026-06-05");

      const { startOfDay, endOfDay } = service.getDayRangeInTimezone(
        "2026-06-05",
        "Asia/Kolkata"
      );
      assert.strictEqual(startOfDay.toISOString(), "2026-06-04T18:30:00.000Z");
      assert.strictEqual(endOfDay.toISOString(), "2026-06-05T18:29:59.999Z");
    }
  );

  await t.test("formats reminder content for 3-day and expiration-day milestones", () => {
    const service = new WarrantyReminderService();
    const product = { name: "MacBook Pro 16" };

    const threeDay = service.formatReminderContent(product, "3_days", 3);
    assert.match(threeDay.title, /MacBook Pro 16 warranty expires in 3 days/);
    assert.match(threeDay.message, /expires in 3 days/);

    const expDay = service.formatReminderContent(product, "0_days", 0);
    assert.match(expDay.title, /MacBook Pro 16 warranty expires today/);
    assert.match(expDay.message, /expires today/);
  });

  await t.test(
    "creates in-app notifications for due milestones and prevents duplicates on re-run",
    async () => {
      const service = new WarrantyReminderService();
      const timestamp = Date.now();
      const user = await User.create({
        name: "Reminder User",
        email: `reminder_inapp_${timestamp}@example.com`,
        password: "password123",
      });

      const refDate = new Date("2026-08-10T01:00:00.000Z"); // 2026-08-10 06:30 IST
      const expiry3d = new Date("2026-08-13T10:00:00.000Z"); // 3 days later in IST

      const product = await Product.create({
        user: user._id,
        name: "Sony Bravia OLED",
        category: "Electronics",
        warrantyExpiry: expiry3d,
      });

      const firstRun = await service.processWarrantyReminders(refDate);
      assert.strictEqual(firstRun.created >= 1, true);
      assert.strictEqual(firstRun.failed, 0);

      const idempotencyKey = Notification.generateIdempotencyKey(
        product._id,
        "3_days",
        expiry3d
      );
      const created = await Notification.findOne({ idempotencyKey });
      assert.ok(created);
      assert.strictEqual(created.isRead, false);
      assert.strictEqual(created.milestone, "3_days");

      // Second run must skip duplicate
      const secondRun = await service.processWarrantyReminders(refDate);
      const skippedEntry = secondRun.details.find(
        (d) => d.productId.toString() === product._id.toString() && d.milestone === "3_days"
      );
      assert.ok(skippedEntry);
      assert.strictEqual(skippedEntry.status, "skipped");

      const totalCount = await Notification.countDocuments({ idempotencyKey });
      assert.strictEqual(totalCount, 1);

      await Notification.deleteMany({ user: user._id });
      await Product.deleteOne({ _id: product._id });
      await User.deleteOne({ _id: user._id });
    }
  );

  await t.test("handles concurrent reminder executions safely without duplicates", async () => {
    const service = new WarrantyReminderService();
    const timestamp = Date.now();
    const user = await User.create({
      name: "Concurrent User",
      email: `concurrent_${timestamp}@example.com`,
      password: "password123",
    });

    const refDate = new Date("2026-09-01T01:00:00.000Z");
    const expiry7d = new Date("2026-09-08T10:00:00.000Z");

    const product = await Product.create({
      user: user._id,
      name: "Dell XPS 15",
      category: "Laptops",
      warrantyExpiry: expiry7d,
    });

    const [runA, runB] = await Promise.all([
      service.processWarrantyReminders(refDate),
      service.processWarrantyReminders(refDate),
    ]);

    assert.strictEqual(runA.failed, 0);
    assert.strictEqual(runB.failed, 0);

    const idempotencyKey = Notification.generateIdempotencyKey(
      product._id,
      "7_days",
      expiry7d
    );
    const totalCount = await Notification.countDocuments({ idempotencyKey });
    assert.strictEqual(totalCount, 1);

    await Notification.deleteMany({ user: user._id });
    await Product.deleteOne({ _id: product._id });
    await User.deleteOne({ _id: user._id });
  });

  await t.test("safely skips products without warrantyExpiry", async () => {
    const service = new WarrantyReminderService();
    const timestamp = Date.now();
    const user = await User.create({
      name: "No Expiry User",
      email: `noexp_${timestamp}@example.com`,
      password: "password123",
    });

    const product = await Product.create({
      user: user._id,
      name: "Generic Desk",
      category: "Furniture",
    });

    const summary = await service.processWarrantyReminders(new Date());
    assert.strictEqual(summary.failed, 0);

    const count = await Notification.countDocuments({ product: product._id });
    assert.strictEqual(count, 0);

    await Product.deleteOne({ _id: product._id });
    await User.deleteOne({ _id: user._id });
  });
});
