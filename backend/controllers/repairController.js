const mongoose = require("mongoose");
const { Repair, Product, Document } = require("../models");
const AppError = require("../utils/AppError");

const VALID_REPAIR_STATUSES = new Set([
  "requested",
  "approved",
  "in_progress",
  "completed",
  "rejected",
]);

const parsePagination = (query) => {
  const parsedPage = parseInt(query.page || "1", 10);
  const parsedLimit = parseInt(query.limit || "20", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(100, parsedLimit)
      : 20;
  return { page, limit, skip: (page - 1) * limit };
};

const createRepairController = ({
  RepairModel = Repair,
  ProductModel = Product,
  DocumentModel = Document,
} = {}) => {
  const createRepair = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const body = req.body || {};
      const productId = body.productId || body.product;

      if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return next(
          new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
        );
      }

      const product = await ProductModel.findOne({
        _id: productId,
        user: userId,
      })
        .select("_id")
        .lean();

      if (!product) {
        return next(
          new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
        );
      }

      if (typeof body.issue !== "string" || body.issue.trim() === "") {
        return next(
          new AppError("Repair issue is required", 422, "VALIDATION_ERROR", [
            { field: "issue", message: "Repair issue is required" },
          ])
        );
      }

      const status =
        typeof body.status === "string" && body.status.trim() !== ""
          ? body.status.trim().toLowerCase()
          : "requested";
      if (!VALID_REPAIR_STATUSES.has(status)) {
        return next(
          new AppError("Invalid repair status", 422, "VALIDATION_ERROR", [
            { field: "status", message: "Invalid repair status" },
          ])
        );
      }

      let repairCost = 0;
      if (body.repairCost !== undefined && body.repairCost !== null && body.repairCost !== "") {
        repairCost = Number(body.repairCost);
        if (!Number.isFinite(repairCost) || repairCost < 0) {
          return next(
            new AppError(
              "repairCost must be a non-negative number",
              422,
              "VALIDATION_ERROR",
              [
                {
                  field: "repairCost",
                  message: "repairCost must be a non-negative number",
                },
              ]
            )
          );
        }
      }

      let repairDate = new Date();
      if (body.repairDate !== undefined && body.repairDate !== null && body.repairDate !== "") {
        repairDate = new Date(body.repairDate);
        if (Number.isNaN(repairDate.getTime())) {
          return next(
            new AppError("repairDate must be a valid date", 422, "VALIDATION_ERROR", [
              { field: "repairDate", message: "repairDate must be a valid date" },
            ])
          );
        }
      }

      let linkedDocumentId = null;
      const rawDocumentId = body.documentId || body.document;
      if (rawDocumentId !== undefined && rawDocumentId !== null && rawDocumentId !== "") {
        if (!mongoose.Types.ObjectId.isValid(rawDocumentId)) {
          return next(
            new AppError("Associated document not found", 404, "DOCUMENT_NOT_FOUND")
          );
        }
        const doc = await DocumentModel.findOne({
          _id: rawDocumentId,
          user: userId,
        });
        if (!doc) {
          return next(
            new AppError("Associated document not found", 404, "DOCUMENT_NOT_FOUND")
          );
        }
        const existingRepair = await RepairModel.findOne({
          user: userId,
          product: product._id,
          document: doc._id,
        })
          .select("_id")
          .lean();
        if (existingRepair) {
          return next(
            new AppError(
              "A repair record has already been created from this document for the selected product",
              409,
              "DUPLICATE_REPAIR"
            )
          );
        }
        linkedDocumentId = doc._id;
        if (!doc.product) {
          doc.product = product._id;
          await doc.save();
        }
      }

      const repair = await RepairModel.create({
        user: userId,
        product: product._id,
        document: linkedDocumentId,
        issue: body.issue.trim(),
        description: typeof body.description === "string" ? body.description.trim() : "",
        status,
        repairCost,
        repairDate,
        notes: typeof body.notes === "string" ? body.notes.trim() : "",
      });

      res.status(201).json({ success: true, data: { repair } });
    } catch (err) {
      next(err);
    }
  };

  const listRepairs = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { page, limit, skip } = parsePagination(req.query);
      const filter = { user: userId };

      if (typeof req.query.productId === "string" && req.query.productId.trim() !== "") {
        if (!mongoose.Types.ObjectId.isValid(req.query.productId.trim())) {
          return next(new AppError("Invalid productId", 400, "INVALID_FILTER"));
        }
        filter.product = req.query.productId.trim();
      }

      if (typeof req.query.status === "string" && req.query.status.trim() !== "") {
        const status = req.query.status.trim().toLowerCase();
        if (!VALID_REPAIR_STATUSES.has(status)) {
          return next(new AppError("Invalid repair status", 400, "INVALID_FILTER"));
        }
        filter.status = status;
      }

      const [repairs, total] = await Promise.all([
        RepairModel.find(filter)
          .populate("product", "name category brand")
          .sort({ repairDate: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        RepairModel.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          repairs,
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

  const getRepairsByProduct = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { productId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const product = await ProductModel.findOne({
        _id: productId,
        user: userId,
      })
        .select("_id")
        .lean();
      if (!product) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const repairs = await RepairModel.find({
        user: userId,
        product: productId,
      })
        .sort({ repairDate: -1 })
        .lean();

      res.status(200).json({ success: true, data: { repairs } });
    } catch (err) {
      next(err);
    }
  };

  const getRepairById = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      const repair = await RepairModel.findOne({ _id: id, user: userId })
        .populate("product", "name category brand")
        .lean();

      if (!repair) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({ success: true, data: { repair } });
    } catch (err) {
      next(err);
    }
  };

  const updateRepair = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      const existing = await RepairModel.findOne({ _id: id, user: userId });
      if (!existing) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      const body = req.body || {};

      if (body.productId !== undefined || body.product !== undefined) {
        const newProductId = body.productId || body.product;
        if (!mongoose.Types.ObjectId.isValid(newProductId)) {
          return next(
            new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
          );
        }
        const ownedProduct = await ProductModel.findOne({
          _id: newProductId,
          user: userId,
        })
          .select("_id")
          .lean();
        if (!ownedProduct) {
          return next(
            new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
          );
        }
        existing.product = ownedProduct._id;
      }

      if (body.issue !== undefined) {
        if (typeof body.issue !== "string" || body.issue.trim() === "") {
          return next(
            new AppError("Repair issue cannot be empty", 422, "VALIDATION_ERROR")
          );
        }
        existing.issue = body.issue.trim();
      }
      if (body.description !== undefined) {
        existing.description =
          typeof body.description === "string" ? body.description.trim() : "";
      }
      if (body.notes !== undefined) {
        existing.notes = typeof body.notes === "string" ? body.notes.trim() : "";
      }
      if (body.status !== undefined) {
        const status = String(body.status).trim().toLowerCase();
        if (!VALID_REPAIR_STATUSES.has(status)) {
          return next(new AppError("Invalid repair status", 422, "VALIDATION_ERROR"));
        }
        existing.status = status;
      }
      if (body.repairCost !== undefined) {
        const cost = Number(body.repairCost);
        if (!Number.isFinite(cost) || cost < 0) {
          return next(
            new AppError("repairCost must be a non-negative number", 422, "VALIDATION_ERROR")
          );
        }
        existing.repairCost = cost;
      }
      if (body.repairDate !== undefined) {
        const parsed = new Date(body.repairDate);
        if (Number.isNaN(parsed.getTime())) {
          return next(new AppError("repairDate must be a valid date", 422, "VALIDATION_ERROR"));
        }
        existing.repairDate = parsed;
      }

      await existing.save();
      res.status(200).json({ success: true, data: { repair: existing } });
    } catch (err) {
      next(err);
    }
  };

  const deleteRepair = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      const deleted = await RepairModel.findOneAndDelete({
        _id: id,
        user: userId,
      });

      if (!deleted) {
        return next(new AppError("Repair not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({
        success: true,
        data: { deleted: true, id: deleted._id },
      });
    } catch (err) {
      next(err);
    }
  };

  return {
    createRepair,
    listRepairs,
    getRepairsByProduct,
    getRepairById,
    updateRepair,
    deleteRepair,
  };
};

module.exports = { createRepairController };
