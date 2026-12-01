/**
 * ProofNest Notification Controller
 *
 * Manages in-app user notifications and read/unread status.
 * Strictly scopes all operations to the authenticated user (multi-tenant isolation).
 */

const mongoose = require("mongoose");
const { Notification } = require("../models");
const AppError = require("../utils/AppError");

const createNotificationController = ({ NotificationModel = Notification } = {}) => {
  /**
   * GET /api/notifications
   * Returns paginated notifications for the authenticated user.
   */
  const getNotifications = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const parsedPage = parseInt(req.query.page || "1", 10);
      const parsedLimit = parseInt(req.query.limit || "20", 10);
      const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
      const limit =
        Number.isFinite(parsedLimit) && parsedLimit >= 1
          ? Math.min(100, parsedLimit)
          : 20;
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

      if (!mongoose.Types.ObjectId.isValid(notificationId)) {
        return next(new AppError("Notification not found", 404, "NOT_FOUND"));
      }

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

  return {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
  };
};

module.exports = { createNotificationController };
