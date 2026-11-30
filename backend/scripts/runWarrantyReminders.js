#!/usr/bin/env node

/**
 * ProofNest Standalone Warranty Reminder Runner
 *
 * Evaluates expiring product warranties across milestones (30d, 7d, 3d, 1d, 0d),
 * atomically creates notification records, dispatches emails, and persists delivery state.
 *
 * Usage: node scripts/runWarrantyReminders.js
 * or:    npm run reminders:run
 */

const path = require("path");
const dotenv = require("dotenv");

// Load backend environment configuration
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const connectDB = require("../config/db");
const { disconnectDB } = require("../config/db");
const { warrantyReminderService } = require("../services/warrantyReminderService");

const run = async () => {
  console.log("===================================================================");
  console.log("  ProofNest Automated Warranty Reminder Execution Runner");
  console.log("===================================================================");
  console.log(`Timestamp: ${new Date().toISOString()}`);
  console.log(`Timezone:  ${warrantyReminderService.getTimezone()}`);

  let hasError = false;

  try {
    console.log("\n[1/3] Connecting to MongoDB...");
    await connectDB();
    console.log("  [PASS] MongoDB connected successfully.");

    console.log("\n[2/3] Processing Warranty Reminder Milestones (30d, 7d, 3d, 1d, 0d)...");
    const summary = await warrantyReminderService.processWarrantyReminders();

    console.log("\n[3/3] Execution Summary:");
    console.log(`  Total Evaluated: ${summary.processed}`);
    console.log(`  Emails Sent:     ${summary.sent}`);
    console.log(`  Skipped:         ${summary.skipped}`);
    console.log(`  Failed:          ${summary.failed}`);

    if (summary.details.length > 0) {
      console.log("\nDetailed Milestone Processing:");
      summary.details.forEach((d) => {
        const info = d.status === "sent" ? `to=${d.to} (msgId=${d.messageId})` : `reason=${d.reason || d.error}`;
        console.log(`  - [${d.milestone}] Product ${d.productId}: ${d.status.toUpperCase()} (${info})`);
      });
    }

    if (summary.failed > 0) {
      hasError = true;
    }
  } catch (err) {
    console.error("\n[Fatal Runner Error]:", err.message);
    hasError = true;
  } finally {
    try {
      await disconnectDB();
      console.log("\n[Database] Disconnected cleanly.");
    } catch (closeErr) {
      console.error("[Database Disconnect Warning]:", closeErr.message);
    }

    console.log("===================================================================");
    process.exit(hasError ? 1 : 0);
  }
};

if (require.main === module) {
  run().catch((err) => {
    console.error("Unhandled process exception:", err);
    process.exit(1);
  });
}

module.exports = { run };
