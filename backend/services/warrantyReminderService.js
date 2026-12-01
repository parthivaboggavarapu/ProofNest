/**
 * ProofNest Warranty Reminder Service
 *
 * Evaluates product warranty expiration milestones (30d, 7d, 3d, 1d, 0d)
 * using accurate calendar-date arithmetic in the configured application timezone
 * (default: Asia/Kolkata).
 * Atomically creates in-app notification records using a unique idempotencyKey
 * to prevent duplicate reminders across concurrent or repeated runs.
 */

const { Product, Notification } = require("../models");

const MILESTONES = [
  { key: "30_days", daysRemaining: 30, label: "in 30 days" },
  { key: "7_days", daysRemaining: 7, label: "in 7 days" },
  { key: "3_days", daysRemaining: 3, label: "in 3 days" },
  { key: "1_day", daysRemaining: 1, label: "in 1 day" },
  { key: "0_days", daysRemaining: 0, label: "today" },
];

class WarrantyReminderService {
  /**
   * Returns the configured application timezone (default Asia/Kolkata).
   */
  getTimezone() {
    return process.env.APP_TIMEZONE || "Asia/Kolkata";
  }

  /**
   * Calculates the target calendar date string (YYYY-MM-DD) for a given days offset
   * evaluated in the specified timezone.
   */
  getTargetDateString(daysOffset, referenceDate = new Date(), timeZone = this.getTimezone()) {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const [year, month, day] = formatter.format(referenceDate).split("-").map(Number);
    const baseUtc = new Date(Date.UTC(year, month - 1, day));
    baseUtc.setUTCDate(baseUtc.getUTCDate() + daysOffset);

    return formatter.format(baseUtc);
  }

  /**
   * Computes UTC start and end bounds corresponding to a full calendar day
   * (00:00:00.000 to 23:59:59.999) in the specified timezone.
   */
  getDayRangeInTimezone(targetDateString, timeZone = this.getTimezone()) {
    const [year, month, day] = targetDateString.split("-").map(Number);
    const dateUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

    const utcDate = new Date(dateUtc.toLocaleString("en-US", { timeZone: "UTC" }));
    const tzDate = new Date(dateUtc.toLocaleString("en-US", { timeZone }));
    const offsetMs = tzDate.getTime() - utcDate.getTime();

    const midnightUtc = Date.UTC(year, month - 1, day);
    const startOfDay = new Date(midnightUtc - offsetMs);
    const endOfDay = new Date(midnightUtc - offsetMs + 86400000 - 1);

    return { startOfDay, endOfDay };
  }

  /**
   * Builds the title and message for an in-app warranty milestone reminder.
   */
  formatReminderContent(product, milestone, daysRemaining) {
    const productName = product.name || "Your product";

    let title = "";
    let message = "";

    if (daysRemaining === 0) {
      title = `ProofNest Alert: Your ${productName} warranty expires today`;
      message =
        "Your product warranty expires today. Please review your warranty details in ProofNest.";
    } else if (daysRemaining === 1) {
      title = `ProofNest Reminder: Your ${productName} warranty expires in 1 day`;
      message =
        "Your product warranty expires tomorrow (in 1 day). Please review your warranty details and take any necessary action.";
    } else {
      title = `ProofNest Reminder: Your ${productName} warranty expires in ${daysRemaining} days`;
      message = `Your product warranty expires in ${daysRemaining} days. Please review your warranty details and contact the retailer or manufacturer if needed.`;
    }

    return { title, message };
  }

  /**
   * Evaluates all warranty milestones for due products and persists in-app notifications.
   * Uses the unique idempotencyKey index to guarantee at-most-once creation even under
   * concurrent executions.
   */
  async processWarrantyReminders(referenceDate = new Date()) {
    const summary = {
      evaluatedAt: new Date().toISOString(),
      timezone: this.getTimezone(),
      processed: 0,
      created: 0,
      skipped: 0,
      failed: 0,
      details: [],
    };

    for (const milestone of MILESTONES) {
      const targetDateString = this.getTargetDateString(milestone.daysRemaining, referenceDate);
      const { startOfDay, endOfDay } = this.getDayRangeInTimezone(targetDateString);

      const products = await Product.find({
        warrantyExpiry: { $gte: startOfDay, $lte: endOfDay },
      }).select("_id user name warrantyExpiry");

      for (const product of products) {
        summary.processed++;

        if (!product.warrantyExpiry) {
          summary.skipped++;
          continue;
        }

        if (!product.user) {
          summary.skipped++;
          summary.details.push({
            productId: product._id,
            milestone: milestone.key,
            status: "skipped",
            reason: "PRODUCT_OWNER_MISSING",
          });
          continue;
        }

        const idempotencyKey = Notification.generateIdempotencyKey(
          product._id,
          milestone.key,
          product.warrantyExpiry
        );

        const { title, message } = this.formatReminderContent(
          product,
          milestone.key,
          milestone.daysRemaining
        );

        try {
          const result = await Notification.updateOne(
            { idempotencyKey },
            {
              $setOnInsert: {
                user: product.user,
                product: product._id,
                type: "warranty_reminder",
                title,
                message,
                warrantyExpiry: product.warrantyExpiry,
                milestone: milestone.key,
                isRead: false,
                idempotencyKey,
              },
            },
            { upsert: true }
          );

          if (result.upsertedCount && result.upsertedCount > 0) {
            summary.created++;
            summary.details.push({
              productId: product._id,
              milestone: milestone.key,
              status: "created",
              idempotencyKey,
            });
          } else {
            summary.skipped++;
            summary.details.push({
              productId: product._id,
              milestone: milestone.key,
              status: "skipped",
              reason: "ALREADY_EXISTS",
            });
          }
        } catch (err) {
          if (err.code === 11000) {
            summary.skipped++;
            summary.details.push({
              productId: product._id,
              milestone: milestone.key,
              status: "skipped",
              reason: "ALREADY_PROCESSED_IDEMPOTENT",
            });
            continue;
          }

          summary.failed++;
          summary.details.push({
            productId: product._id,
            milestone: milestone.key,
            status: "failed",
            error: err.message,
          });
        }
      }
    }

    return summary;
  }
}

module.exports = WarrantyReminderService;
module.exports.warrantyReminderService = new WarrantyReminderService();
module.exports.MILESTONES = MILESTONES;
