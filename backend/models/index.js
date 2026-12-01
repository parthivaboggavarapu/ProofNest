/**
 * ProofNest Mongoose Models Barrel Export
 * 
 * Provides centralized access to all database models for the ProofNest application.
 */

const User = require("./User");
const Product = require("./Product");
const Document = require("./Document");
const Repair = require("./Repair");
const Notification = require("./Notification");
const UserAiCredential = require("./UserAiCredential");

module.exports = {
  User,
  Product,
  Document,
  Repair,
  Notification,
  UserAiCredential,
};

