/**
 * ProofNest Notification Controller
 *
 * Manages user notifications, read/unread status, and email notification preferences.
 * Strictly scopes all operations to the authenticated user (multi-tenant isolation).
 */

const { Notification, User } = require("../models");
const AppError = require("../utils/AppError");

const createNotificationController = ({ NotificationModel = Notification, UserModel = User } = {}) => {
  /**
   * GET /api/notifications
   * Returns paginated notifications for the authenticated user.
   */
  const getNotifications = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const page = Math.max(1, parseInt(req.query.page || "1", 10));
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || "20", 10)));
      const skip = (page - 1) * limit;

      const filter = { user: userId };
      if (req.query.unreadOnly === "true") {
        filter.isRead = false;
      }

      const [notifications, total] = await Promise.all([
        NotificationModel.find(filter)
          .populate("product", "name category warrantyExpiry brand")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        NotificationModel.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          notifications,
          pagination: {
            total,
            page,
            limit,
            pages: Math.ceil(total / limit) || 1,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/notifications/unread-count
   * Returns the count of unread notifications for the authenticated user.
   */
  const getUnreadCount = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const unreadCount = await NotificationModel.countDocuments({
        user: userId,
        isRead: false,
      });

      res.status(200).json({
        success: true,
        data: { unreadCount },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/notifications/:id/read
   * Marks a specific notification as read, strictly verifying ownership.
   */
  const markAsRead = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const notificationId = req.params.id;

      const notification = await NotificationModel.findOneAndUpdate(
        { _id: notificationId, user: userId },
        { isRead: true },
        { returnDocument: "after" }
      ).populate("product", "name category warrantyExpiry");

      if (!notification) {
        return next(new AppError("Notification not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({
        success: true,
        data: { notification },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/notifications/read-all
   * Marks all unread notifications as read for the authenticated user.
   */
  const markAllAsRead = async (req, res, next) => {
    try {
      const userId = req.session.userId;

      const result = await NotificationModel.updateMany(
        { user: userId, isRead: false },
        { isRead: true }
      );

      res.status(200).json({
        success: true,
        data: { updatedCount: result.modifiedCount },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/notifications/preferences
   * Toggles the authenticated user's email notification preference.
   */
  const updatePreferences = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { emailNotificationsEnabled } = req.body;

      if (typeof emailNotificationsEnabled !== "boolean") {
        return next(
          new AppError(
            "emailNotificationsEnabled must be a boolean",
            400,
            "INVALID_PREFERENCE"
          )
        );
      }

      const user = await UserModel.findByIdAndUpdate(
        userId,
        { emailNotificationsEnabled },
        { returnDocument: "after" }
      );

      if (!user) {
        return next(new AppError("User not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({
        success: true,
        data: {
          emailNotificationsEnabled: user.emailNotificationsEnabled,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  return {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    updatePreferences,
  };
};

module.exports = { createNotificationController };
