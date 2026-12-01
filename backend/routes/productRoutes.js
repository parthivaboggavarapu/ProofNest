const express = require("express");
const { createProductController } = require("../controllers/productController");
const { createRequireAuth } = require("../middleware/auth");
const { User, Product, Document, Repair } = require("../models");

const createProductRoutes = ({
  UserModel = User,
  ProductModel = Product,
  DocumentModel = Document,
  RepairModel = Repair,
  timezone,
} = {}) => {
  const router = express.Router();
  const controller = createProductController({
    ProductModel,
    DocumentModel,
    RepairModel,
    timezone,
  });
  const requireAuth = createRequireAuth(UserModel);

  router.use(requireAuth);

  router.post("/", controller.createProduct);
  router.get("/", controller.listProducts);
  router.get("/:id", controller.getProductById);
  router.put("/:id", controller.updateProduct);
  router.patch("/:id", controller.updateProduct);
  router.delete("/:id", controller.deleteProduct);
  router.get("/:id/warranty", controller.getWarrantyDetails);
  router.get("/:id/documents", controller.getProductDocuments);
  router.get("/:id/repairs", controller.getProductRepairs);

  return router;
};

module.exports = createProductRoutes;
