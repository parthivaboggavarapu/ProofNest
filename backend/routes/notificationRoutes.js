/**
 * ProofNest Notification Routes
 *
 * Routes for retrieving notifications, checking unread counts,
 * marking as read, and managing email notification preferences.
 */

const express = require("express");
const { createNotificationController } = require("../controllers/notificationController");
const { createRequireAuth } = require("../middleware/auth");
const { User, Notification } = require("../models");

const createNotificationRoutes = ({
  UserModel = User,
  NotificationModel = Notification,
} = {}) => {
  const router = express.Router();
  const controller = createNotificationController({ UserModel, NotificationModel });
  const requireAuth = createRequireAuth(UserModel);

  // All notification routes require authenticated session
  router.use(requireAuth);

  router.get("/", controller.getNotifications);
  router.get("/unread-count", controller.getUnreadCount);
  router.patch("/read-all", controller.markAllAsRead);
  router.patch("/preferences", controller.updatePreferences);
  router.patch("/:id/read", controller.markAsRead);

  return router;
};

module.exports = createNotificationRoutes;
