const express = require("express");
const { createAiCredentialController } = require("../controllers/aiCredentialController");
const { createRequireAuth } = require("../middleware/auth");
const { User, UserAiCredential } = require("../models");

const createAiCredentialRoutes = ({
  UserModel = User,
  CredentialModel = UserAiCredential,
  encryptionKey,
  fetchImpl,
} = {}) => {
  const router = express.Router();
  const controller = createAiCredentialController({
    CredentialModel,
    encryptionKey,
    fetchImpl,
  });
  const requireAuth = createRequireAuth(UserModel);

  router.use(requireAuth);

  router.get("/openrouter", controller.getOpenRouterStatus);
  router.put("/openrouter", controller.upsertOpenRouterKey);
  router.delete("/openrouter", controller.deleteOpenRouterKey);
  router.post("/openrouter/verify", controller.verifyOpenRouterKey);

  return router;
};

module.exports = createAiCredentialRoutes;
