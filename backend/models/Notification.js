/**
 * ProofNest Notification Model
 *
 * Stores user notifications and tracks warranty reminder delivery state.
 * Employs a unique idempotencyKey to prevent duplicate reminder events.
 */

const mongoose = require("mongoose");

const REMINDER_MILESTONES = [
  "30_days",
  "7_days",
  "3_days",
  "1_day",
  "0_days",
];

const EMAIL_STATUSES = [
  "pending",
  "sent",
  "failed",
  "skipped",
];

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User reference is required"],
      index: true,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: [true, "Product reference is required"],
      index: true,
    },
    type: {
      type: String,
      required: [true, "Notification type is required"],
      default: "warranty_reminder",
      trim: true,
    },
    title: {
      type: String,
      required: [true, "Notification title is required"],
      trim: true,
      maxlength: [200, "Title cannot exceed 200 characters"],
    },
    message: {
      type: String,
      required: [true, "Notification message is required"],
      trim: true,
      maxlength: [1000, "Message cannot exceed 1000 characters"],
    },
    warrantyExpiry: {
      type: Date,
      required: [true, "Warranty expiry date is required"],
    },
    milestone: {
      type: String,
      required: [true, "Reminder milestone is required"],
      enum: {
        values: REMINDER_MILESTONES,
        message: "Milestone must be one of: " + REMINDER_MILESTONES.join(", "),
      },
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    emailStatus: {
      type: String,
      enum: {
        values: EMAIL_STATUSES,
        message: "Email status must be one of: " + EMAIL_STATUSES.join(", "),
      },
      default: "pending",
      index: true,
    },
    emailAttempts: {
      type: Number,
      default: 0,
      min: [0, "Email attempts cannot be negative"],
    },
    sentAt: {
      type: Date,
      default: null,
    },
    error: {
      type: String,
      default: null,
      maxlength: [500, "Error summary cannot exceed 500 characters"],
    },
    idempotencyKey: {
      type: String,
      required: [true, "Idempotency key is required"],
      unique: true,
      trim: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound query indexes for efficient user dashboard and unread queries
notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ product: 1, milestone: 1 });

/**
 * Generates a standardized idempotency key distinguishing product, expiry date, and milestone.
 * Format: {productId}_{milestone}_{YYYY-MM-DD}
 */
notificationSchema.statics.generateIdempotencyKey = function (productId, milestone, expiryDate) {
  const pId = productId.toString();
  const dateStr = expiryDate instanceof Date ? expiryDate.toISOString().slice(0, 10) : new Date(expiryDate).toISOString().slice(0, 10);
  return `${pId}_${milestone}_${dateStr}`;
};

const Notification = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);

module.exports = Notification;
