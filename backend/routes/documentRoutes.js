const express = require("express");
const { createDocumentController } = require("../controllers/documentController");
const { createRequireAuth } = require("../middleware/auth");
const { singleFileUpload } = require("../middleware/upload");
const { User, Document, Product } = require("../models");
const gridfsService = require("../services/gridfsService");

const createDocumentRoutes = ({
  UserModel = User,
  DocumentModel = Document,
  ProductModel = Product,
  storage = gridfsService,
} = {}) => {
  const router = express.Router();
  const controller = createDocumentController({
    DocumentModel,
    ProductModel,
    storage,
  });
  const requireAuth = createRequireAuth(UserModel);

  router.use(requireAuth);

  router.post("/", singleFileUpload("file"), controller.uploadDocument);
  router.get("/", controller.listDocuments);
  router.get("/product/:productId", controller.getDocumentsByProduct);
  router.get("/:id", controller.getDocumentById);
  router.patch("/:id", controller.updateDocument);
  router.get("/:id/download", controller.downloadDocument);
  router.delete("/:id", controller.deleteDocument);

  return router;
};

module.exports = createDocumentRoutes;
