const express = require("express");
const rateLimit = require("express-rate-limit");
const { createAiController } = require("../controllers/aiController");
const { createRequireAuth } = require("../middleware/auth");
const { singleFileUpload } = require("../middleware/upload");
const { AiServiceClient } = require("../services/aiClient");
const { User, Document, Product, UserAiCredential } = require("../models");
const gridfsService = require("../services/gridfsService");

const createAiRoutes = ({
  config,
  UserModel = User,
  DocumentModel = Document,
  ProductModel = Product,
  CredentialModel = UserAiCredential,
  storage = gridfsService,
  aiClient,
} = {}) => {
  const router = express.Router();
  const client =
    aiClient ||
    new AiServiceClient({
      baseUrl: config && config.AI_SERVICE_URL,
      apiKey: config && config.AI_SERVICE_API_KEY,
      timeoutMs: config && config.AI_SERVICE_TIMEOUT_MS,
      environment: config && config.NODE_ENV,
    });

  const controller = createAiController({
    aiClient: client,
    DocumentModel,
    ProductModel,
    CredentialModel,
    encryptionKey: config && config.USER_AI_KEY_ENCRYPTION_KEY,
    ocrEnabled:
      config && typeof config.ENABLE_OCR === "boolean"
        ? config.ENABLE_OCR
        : config && config.NODE_ENV === "test",
    storage,
  });

  const requireAuth = createRequireAuth(UserModel);
  const aiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many AI requests. Please try again later.",
          details: [],
        },
      });
    },
  });

  router.use(requireAuth);
  router.use(aiLimiter);

  router.post("/extract", singleFileUpload("file"), controller.extractDocument);
  router.post("/classify", singleFileUpload("file"), controller.classifyDocument);
  router.post("/validate", controller.validateExtractedData);
  router.post("/chat", controller.chat);
  router.post("/embeddings", controller.generateEmbeddings);
  router.post("/similarity", controller.searchSimilar);

  return router;
};

module.exports = createAiRoutes;
