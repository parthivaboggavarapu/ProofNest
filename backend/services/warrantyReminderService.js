/**
 * ProofNest Warranty Reminder Service
 *
 * Evaluates product warranty expiration milestones (30d, 7d, 3d, 1d, 0d)
 * using accurate calendar-date arithmetic in the configured application timezone.
 * Atomically creates notification records to prevent duplicate reminders across runs.
 */

const { Product, Notification } = require("../models");
const { emailService } = require("./emailService");

const MILESTONES = [
  { key: "30_days", daysRemaining: 30, label: "in 30 days" },
  { key: "7_days", daysRemaining: 7, label: "in 7 days" },
  { key: "3_days", daysRemaining: 3, label: "in 3 days" },
  { key: "1_day", daysRemaining: 1, label: "in 1 day" },
  { key: "0_days", daysRemaining: 0, label: "today" },
];

class WarrantyReminderService {
  constructor(customEmailService = emailService) {
    this.emailService = customEmailService;
  }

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
    // Determine the calendar date in target timezone
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const [year, month, day] = formatter.format(referenceDate).split("-").map(Number);
    // Create base date in UTC representing midnight of today in the timezone
    const baseUtc = new Date(Date.UTC(year, month - 1, day));
    // Add the day offset
    baseUtc.setUTCDate(baseUtc.getUTCDate() + daysOffset);

    return formatter.format(baseUtc);
  }

  /**
   * Computes UTC start and end bounds corresponding to a full calendar day (00:00:00.000 to 23:59:59.999)
   * in the specified timezone.
   */
  getDayRangeInTimezone(targetDateString, timeZone = this.getTimezone()) {
    const [year, month, day] = targetDateString.split("-").map(Number);
    const dateUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

    // Calculate timezone offset for this date
    const utcDate = new Date(dateUtc.toLocaleString("en-US", { timeZone: "UTC" }));
    const tzDate = new Date(dateUtc.toLocaleString("en-US", { timeZone }));
    const offsetMs = tzDate.getTime() - utcDate.getTime();

    const midnightUtc = Date.UTC(year, month - 1, day);
    const startOfDay = new Date(midnightUtc - offsetMs);
    const endOfDay = new Date(midnightUtc - offsetMs + 86400000 - 1);

    return { startOfDay, endOfDay };
  }

  /**
   * Builds the subject, plain-text message, and styled HTML for a warranty milestone reminder.
   */
  formatReminderContent(product, milestone, daysRemaining) {
    const productName = product.name || "Your product";
    const expiryStr = product.warrantyExpiry
      ? new Date(product.warrantyExpiry).toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: this.getTimezone(),
        })
      : "Upcoming";

    let subject = "";
    let message = "";

    if (daysRemaining === 0) {
      subject = `ProofNest Alert: Your ${productName} warranty expires today`;
      message = `Your product warranty expires today. Please review your warranty details in ProofNest.`;
    } else if (daysRemaining === 1) {
      subject = `ProofNest Reminder: Your ${productName} warranty expires in 1 day`;
      message = `Your product warranty expires tomorrow (in 1 day). Please review your warranty details and take any necessary action.`;
    } else if (daysRemaining === 3) {
      subject = `ProofNest Reminder: Your ${productName} warranty expires in 3 days`;
      message = `Your product warranty expires in 3 days. Please review your warranty details and contact the retailer or manufacturer if needed.`;
    } else {
      subject = `ProofNest Reminder: Your ${productName} warranty expires in ${daysRemaining} days`;
      message = `Your product warranty expires in ${daysRemaining} days. Please review your warranty details and contact the retailer or manufacturer if needed.`;
    }

    const textBody = `Hello,

This is an automated warranty reminder from ProofNest.

Product: ${productName}
Warranty Expiration Date: ${expiryStr}
Status: Expires ${daysRemaining === 0 ? "today" : `in ${daysRemaining} day${daysRemaining > 1 ? "s" : ""}`}

${message}

Please sign in to ProofNest to view your receipts, manuals, and warranty documents.

Thank you,
ProofNest Team`;

    const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2937; margin: 0; padding: 20px; background-color: #f3f4f6; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e5e7eb; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: #1e3a8a; padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 700; }
    .content { padding: 32px 24px; }
    .badge { display: inline-block; background: ${daysRemaining <= 3 ? "#fee2e2" : "#fef3c7"}; color: ${daysRemaining <= 3 ? "#991b1b" : "#92400e"}; font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 9999px; margin-bottom: 16px; }
    .product-box { background: #f8fafc; border-left: 4px solid #3b82f6; padding: 16px; margin: 20px 0; border-radius: 4px; }
    .product-name { font-size: 16px; font-weight: bold; color: #111827; }
    .product-detail { margin-top: 6px; font-size: 14px; color: #4b5563; }
    .footer { padding: 20px; font-size: 12px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; background: #f9fafb; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>ProofNest</h1>
    </div>
    <div class="content">
      <span class="badge">Warranty Expiry Notice</span>
      <p>Hello,</p>
      <p>This is an automated notification regarding your registered item.</p>
      <div class="product-box">
        <div class="product-name">${productName}</div>
        <div class="product-detail"><strong>Warranty Expiry:</strong> ${expiryStr}</div>
        <div class="product-detail"><strong>Days Remaining:</strong> ${daysRemaining === 0 ? "Expires Today" : `${daysRemaining} day${daysRemaining > 1 ? "s" : ""}`}</div>
      </div>
      <p>${message}</p>
      <p>You can view your receipts, manuals, and service history anytime in your ProofNest dashboard.</p>
      <p>Thank you,<br><strong>ProofNest Team</strong></p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ProofNest. All rights reserved.
    </div>
  </div>
</body>
</html>
`;

    return { subject, message, textBody, htmlBody };
  }

  /**
   * Evaluates all warranty milestones for due products and processes reminders.
   * Atomically claims notification records using the compound unique idempotencyKey.
   * Returns execution summary counts.
   */
  async processWarrantyReminders(referenceDate = new Date()) {
    const summary = {
      evaluatedAt: new Date().toISOString(),
      timezone: this.getTimezone(),
      processed: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
      details: [],
    };

    const emailConfig = this.emailService.getConfig();
    const isEmailEnabled = emailConfig.enabled;

    for (const milestone of MILESTONES) {
      const targetDateString = this.getTargetDateString(milestone.daysRemaining, referenceDate);
      const { startOfDay, endOfDay } = this.getDayRangeInTimezone(targetDateString);

      // Query products expiring on this milestone calendar date
      const products = await Product.find({
        warrantyExpiry: { $gte: startOfDay, $lte: endOfDay },
      }).populate("user");

      for (const product of products) {
        summary.processed++;

        // Invariant checks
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

        const user = product.user;
        const idempotencyKey = Notification.generateIdempotencyKey(
          product._id,
          milestone.key,
          product.warrantyExpiry
        );

        const { subject, message, textBody, htmlBody } = this.formatReminderContent(
          product,
          milestone.key,
          milestone.daysRemaining
        );

        // Atomic notification reservation to ensure strict idempotency across overlapping runs
        let notification;
        try {
          notification = await Notification.create({
            user: user._id,
            product: product._id,
            type: "warranty_reminder",
            title: subject,
            message: message,
            warrantyExpiry: product.warrantyExpiry,
            milestone: milestone.key,
            emailStatus: "pending",
            emailAttempts: 0,
            idempotencyKey,
          });
        } catch (err) {
          if (err.code === 11000) {
            // Duplicate key: reminder for this product, milestone, and expiry date has already been processed
            summary.skipped++;
            summary.details.push({
              productId: product._id,
              milestone: milestone.key,
              status: "skipped",
              reason: "ALREADY_PROCESSED_IDEMPOTENT",
            });
            continue;
          }
          throw err;
        }

        // Determine email dispatch eligibility
        const userEmail = (user.email || "").trim();
        const isEmailValid = userEmail.includes("@");
        const isUserOptedIn = user.emailNotificationsEnabled !== false;

        if (!isEmailEnabled || !isUserOptedIn || !isEmailValid) {
          notification.emailStatus = "skipped";
          notification.error = !isEmailValid
            ? "User email is missing or invalid"
            : !isUserOptedIn
            ? "User opted out of email notifications"
            : "Email notifications are disabled globally (NOTIFICATION_EMAIL_ENABLED=false)";
          await notification.save();

          summary.skipped++;
          summary.details.push({
            productId: product._id,
            milestone: milestone.key,
            status: "skipped",
            reason: notification.error,
          });
          continue;
        }

        // Dispatch email notification
        try {
          notification.emailAttempts += 1;
          const sendResult = await this.emailService.sendEmail({
            to: userEmail,
            subject,
            text: textBody,
            html: htmlBody,
          });

          notification.emailStatus = "sent";
          notification.sentAt = new Date();
          notification.error = null;
          await notification.save();

          summary.sent++;
          summary.details.push({
            productId: product._id,
            milestone: milestone.key,
            status: "sent",
            messageId: sendResult.messageId,
            to: userEmail,
          });
        } catch (sendErr) {
          const sanitizedErr = this.emailService.sanitizeError(sendErr);
          notification.emailStatus = "failed";
          notification.error = sanitizedErr.slice(0, 500);
          await notification.save();

          summary.failed++;
          summary.details.push({
            productId: product._id,
            milestone: milestone.key,
            status: "failed",
            error: sanitizedErr,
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
