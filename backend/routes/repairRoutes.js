const express = require("express");
const { createRepairController } = require("../controllers/repairController");
const { createRequireAuth } = require("../middleware/auth");
const { User, Repair, Product } = require("../models");

const createRepairRoutes = ({
  UserModel = User,
  RepairModel = Repair,
  ProductModel = Product,
} = {}) => {
  const router = express.Router();
  const controller = createRepairController({ RepairModel, ProductModel });
  const requireAuth = createRequireAuth(UserModel);

  router.use(requireAuth);

  router.post("/", controller.createRepair);
  router.get("/", controller.listRepairs);
  router.get("/product/:productId", controller.getRepairsByProduct);
  router.get("/:id", controller.getRepairById);
  router.put("/:id", controller.updateRepair);
  router.patch("/:id", controller.updateRepair);
  router.delete("/:id", controller.deleteRepair);

  return router;
};

module.exports = createRepairRoutes;
