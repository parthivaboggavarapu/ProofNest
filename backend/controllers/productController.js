const mongoose = require("mongoose");
const { Product, Document, Repair } = require("../models");
const AppError = require("../utils/AppError");
const { MILESTONES } = require("../services/warrantyReminderService");

const VALID_STATUSES = new Set(["active", "repair", "expired"]);

const parseOptionalDate = (value, fieldName) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldName} must be a valid date`, 422, "VALIDATION_ERROR", [
      { field: fieldName, message: `${fieldName} must be a valid date` },
    ]);
  }
  return parsed;
};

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

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createProductController = ({
  ProductModel = Product,
  DocumentModel = Document,
  RepairModel = Repair,
  timezone = process.env.APP_TIMEZONE || "Asia/Kolkata",
} = {}) => {
  const createProduct = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const body = req.body || {};

      if (typeof body.name !== "string" || body.name.trim() === "") {
        return next(
          new AppError("Product name is required", 422, "VALIDATION_ERROR", [
            { field: "name", message: "Product name is required" },
          ])
        );
      }
      if (typeof body.category !== "string" || body.category.trim() === "") {
        return next(
          new AppError("Category is required", 422, "VALIDATION_ERROR", [
            { field: "category", message: "Category is required" },
          ])
        );
      }

      const purchaseDate = parseOptionalDate(body.purchaseDate, "purchaseDate");
      const warrantyExpiry = parseOptionalDate(body.warrantyExpiry, "warrantyExpiry");

      if (purchaseDate && warrantyExpiry && warrantyExpiry < purchaseDate) {
        return next(
          new AppError(
            "warrantyExpiry cannot be earlier than purchaseDate",
            422,
            "VALIDATION_ERROR",
            [
              {
                field: "warrantyExpiry",
                message: "warrantyExpiry cannot be earlier than purchaseDate",
              },
            ]
          )
        );
      }

      let purchasePrice = 0;
      if (body.purchasePrice !== undefined && body.purchasePrice !== null && body.purchasePrice !== "") {
        purchasePrice = Number(body.purchasePrice);
        if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
          return next(
            new AppError(
              "purchasePrice must be a non-negative number",
              422,
              "VALIDATION_ERROR",
              [
                {
                  field: "purchasePrice",
                  message: "purchasePrice must be a non-negative number",
                },
              ]
            )
          );
        }
      }

      const status =
        typeof body.status === "string" && body.status.trim() !== ""
          ? body.status.trim().toLowerCase()
          : "active";
      if (!VALID_STATUSES.has(status)) {
        return next(
          new AppError(
            "Status must be active, repair, or expired",
            422,
            "VALIDATION_ERROR",
            [{ field: "status", message: "Status must be active, repair, or expired" }]
          )
        );
      }

      const serialNumber =
        typeof body.serialNumber === "string" && body.serialNumber.trim() !== ""
          ? body.serialNumber.trim()
          : null;

      const product = await ProductModel.create({
        user: userId,
        name: body.name.trim(),
        brand: typeof body.brand === "string" ? body.brand.trim() : "",
        model: typeof body.model === "string" ? body.model.trim() : "",
        serialNumber,
        category: body.category.trim(),
        purchaseDate,
        warrantyExpiry,
        purchasePrice,
        status,
      });

      res.status(201).json({ success: true, data: { product } });
    } catch (err) {
      if (err && err.code === 11000) {
        return next(
          new AppError(
            "A product with this serial number already exists for your account",
            409,
            "DUPLICATE_SERIAL_NUMBER"
          )
        );
      }
      next(err);
    }
  };

  const listProducts = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { page, limit, skip } = parsePagination(req.query);

      const filter = { user: userId };

      if (typeof req.query.category === "string" && req.query.category.trim() !== "") {
        filter.category = req.query.category.trim();
      }

      if (typeof req.query.status === "string" && req.query.status.trim() !== "") {
        const status = req.query.status.trim().toLowerCase();
        if (!VALID_STATUSES.has(status)) {
          return next(
            new AppError("Invalid status filter", 400, "INVALID_FILTER")
          );
        }
        filter.status = status;
      }

      const searchTerm =
        typeof req.query.search === "string"
          ? req.query.search.trim()
          : typeof req.query.q === "string"
          ? req.query.q.trim()
          : "";

      if (searchTerm !== "") {
        const regex = new RegExp(escapeRegex(searchTerm.slice(0, 100)), "i");
        filter.$or = [
          { name: regex },
          { brand: regex },
          { model: regex },
          { serialNumber: regex },
          { category: regex },
        ];
      }

      const [products, total] = await Promise.all([
        ProductModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        ProductModel.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          products,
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

  const getProductById = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const product = await ProductModel.findOne({ _id: id, user: userId }).lean();
      if (!product) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({ success: true, data: { product } });
    } catch (err) {
      next(err);
    }
  };

  const updateProduct = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const existing = await ProductModel.findOne({ _id: id, user: userId });
      if (!existing) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const body = req.body || {};
      const updates = {};

      if (body.name !== undefined) {
        if (typeof body.name !== "string" || body.name.trim() === "") {
          return next(
            new AppError("Product name cannot be empty", 422, "VALIDATION_ERROR", [
              { field: "name", message: "Product name cannot be empty" },
            ])
          );
        }
        updates.name = body.name.trim();
      }
      if (body.brand !== undefined) {
        updates.brand = typeof body.brand === "string" ? body.brand.trim() : "";
      }
      if (body.model !== undefined) {
        updates.model = typeof body.model === "string" ? body.model.trim() : "";
      }
      if (body.serialNumber !== undefined) {
        updates.serialNumber =
          typeof body.serialNumber === "string" && body.serialNumber.trim() !== ""
            ? body.serialNumber.trim()
            : null;
      }
      if (body.category !== undefined) {
        if (typeof body.category !== "string" || body.category.trim() === "") {
          return next(
            new AppError("Category cannot be empty", 422, "VALIDATION_ERROR", [
              { field: "category", message: "Category cannot be empty" },
            ])
          );
        }
        updates.category = body.category.trim();
      }
      if (body.purchasePrice !== undefined) {
        const price = Number(body.purchasePrice);
        if (!Number.isFinite(price) || price < 0) {
          return next(
            new AppError(
              "purchasePrice must be a non-negative number",
              422,
              "VALIDATION_ERROR",
              [
                {
                  field: "purchasePrice",
                  message: "purchasePrice must be a non-negative number",
                },
              ]
            )
          );
        }
        updates.purchasePrice = price;
      }
      if (body.status !== undefined) {
        const status = String(body.status).trim().toLowerCase();
        if (!VALID_STATUSES.has(status)) {
          return next(
            new AppError(
              "Status must be active, repair, or expired",
              422,
              "VALIDATION_ERROR",
              [{ field: "status", message: "Status must be active, repair, or expired" }]
            )
          );
        }
        updates.status = status;
      }
      if (body.purchaseDate !== undefined) {
        updates.purchaseDate =
          body.purchaseDate === null || body.purchaseDate === ""
            ? null
            : parseOptionalDate(body.purchaseDate, "purchaseDate");
      }
      if (body.warrantyExpiry !== undefined) {
        updates.warrantyExpiry =
          body.warrantyExpiry === null || body.warrantyExpiry === ""
            ? null
            : parseOptionalDate(body.warrantyExpiry, "warrantyExpiry");
      }

      const effectivePurchase =
        updates.purchaseDate !== undefined ? updates.purchaseDate : existing.purchaseDate;
      const effectiveExpiry =
        updates.warrantyExpiry !== undefined
          ? updates.warrantyExpiry
          : existing.warrantyExpiry;

      if (effectivePurchase && effectiveExpiry && effectiveExpiry < effectivePurchase) {
        return next(
          new AppError(
            "warrantyExpiry cannot be earlier than purchaseDate",
            422,
            "VALIDATION_ERROR",
            [
              {
                field: "warrantyExpiry",
                message: "warrantyExpiry cannot be earlier than purchaseDate",
              },
            ]
          )
        );
      }

      Object.assign(existing, updates);
      await existing.save();

      res.status(200).json({ success: true, data: { product: existing } });
    } catch (err) {
      if (err && err.code === 11000) {
        return next(
          new AppError(
            "A product with this serial number already exists for your account",
            409,
            "DUPLICATE_SERIAL_NUMBER"
          )
        );
      }
      next(err);
    }
  };

  const deleteProduct = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const deleted = await ProductModel.findOneAndDelete({
        _id: id,
        user: userId,
      });

      if (!deleted) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({
        success: true,
        data: { deleted: true, id: deleted._id },
      });
    } catch (err) {
      next(err);
    }
  };

  const getWarrantyDetails = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const product = await ProductModel.findOne({ _id: id, user: userId }).lean();
      if (!product) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      if (!product.warrantyExpiry) {
        return res.status(200).json({
          success: true,
          data: {
            warranty: {
              productId: product._id,
              productName: product.name,
              hasWarranty: false,
              purchaseDate: product.purchaseDate || null,
              warrantyExpiry: null,
              daysRemaining: null,
              isExpired: false,
              status: product.status,
              timezone,
              milestones: MILESTONES.map((m) => m.key),
            },
          },
        });
      }

      const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const todayParts = formatter.format(new Date()).split("-").map(Number);
      const expiryParts = formatter
        .format(new Date(product.warrantyExpiry))
        .split("-")
        .map(Number);

      const todayUtc = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
      const expiryUtc = Date.UTC(expiryParts[0], expiryParts[1] - 1, expiryParts[2]);
      const daysRemaining = Math.round((expiryUtc - todayUtc) / 86400000);

      res.status(200).json({
        success: true,
        data: {
          warranty: {
            productId: product._id,
            productName: product.name,
            hasWarranty: true,
            purchaseDate: product.purchaseDate || null,
            warrantyExpiry: product.warrantyExpiry,
            daysRemaining,
            isExpired: daysRemaining < 0,
            status: daysRemaining < 0 ? "expired" : product.status,
            timezone,
            milestones: MILESTONES.map((m) => m.key),
          },
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const getProductDocuments = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const product = await ProductModel.findOne({ _id: id, user: userId })
        .select("_id")
        .lean();
      if (!product) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const documents = await DocumentModel.find({
        user: userId,
        product: id,
      })
        .sort({ uploadedAt: -1 })
        .lean();

      res.status(200).json({ success: true, data: { documents } });
    } catch (err) {
      next(err);
    }
  };

  const getProductRepairs = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const product = await ProductModel.findOne({ _id: id, user: userId })
        .select("_id")
        .lean();
      if (!product) {
        return next(new AppError("Product not found", 404, "NOT_FOUND"));
      }

      const repairs = await RepairModel.find({
        user: userId,
        product: id,
      })
        .sort({ repairDate: -1 })
        .lean();

      res.status(200).json({ success: true, data: { repairs } });
    } catch (err) {
      next(err);
    }
  };

  return {
    createProduct,
    listProducts,
    getProductById,
    updateProduct,
    deleteProduct,
    getWarrantyDetails,
    getProductDocuments,
    getProductRepairs,
  };
};

module.exports = { createProductController };
