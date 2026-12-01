const mongoose = require("mongoose");
const { Document, Product } = require("../models");
const AppError = require("../utils/AppError");
const { validateUploadedFile } = require("../utils/fileValidation");
const gridfsService = require("../services/gridfsService");

const VALID_DOCUMENT_TYPES = new Set([
  "receipt",
  "invoice",
  "warranty",
  "manual",
  "repair",
  "other",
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

const createDocumentController = ({
  DocumentModel = Document,
  ProductModel = Product,
  storage = gridfsService,
} = {}) => {
  const uploadDocument = async (req, res, next) => {
    let uploadedGridFsId = null;
    try {
      const userId = req.session.userId;
      const file = req.file;

      if (!file) {
        return next(
          new AppError("A document file is required", 400, "FILE_REQUIRED")
        );
      }

      const validation = validateUploadedFile(file);
      if (!validation.valid) {
        return next(
          new AppError(validation.error, 422, "INVALID_FILE", [
            { field: "file", message: validation.error },
          ])
        );
      }

      const body = req.body || {};
      const title =
        typeof body.title === "string" && body.title.trim() !== ""
          ? body.title.trim().slice(0, 200)
          : validation.sanitizedName;

      const rawType =
        typeof body.type === "string" && body.type.trim() !== ""
          ? body.type.trim().toLowerCase()
          : "other";
      if (!VALID_DOCUMENT_TYPES.has(rawType)) {
        return next(
          new AppError(
            "Invalid document type",
            422,
            "VALIDATION_ERROR",
            [{ field: "type", message: "Invalid document type" }]
          )
        );
      }

      let productId = null;
      if (body.productId !== undefined && body.productId !== null && body.productId !== "") {
        if (!mongoose.Types.ObjectId.isValid(body.productId)) {
          return next(
            new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
          );
        }
        const product = await ProductModel.findOne({
          _id: body.productId,
          user: userId,
        })
          .select("_id")
          .lean();
        if (!product) {
          return next(
            new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
          );
        }
        productId = product._id;
      }

      const stored = await storage.uploadBufferToGridFS({
        buffer: file.buffer,
        filename: validation.sanitizedName,
        contentType: validation.detectedMime,
        metadata: {
          userId: userId.toString(),
          productId: productId ? productId.toString() : null,
        },
      });
      uploadedGridFsId = stored.fileId;

      const docId = new mongoose.Types.ObjectId();
      const document = await DocumentModel.create({
        _id: docId,
        user: userId,
        product: productId,
        title,
        type: rawType,
        fileUrl: `/api/documents/${docId.toString()}/download`,
        gridfsFileId: stored.fileId,
        fileName: validation.sanitizedName,
        fileSize: stored.length,
        mimeType: validation.detectedMime,
      });

      res.status(201).json({ success: true, data: { document } });
    } catch (err) {
      if (uploadedGridFsId) {
        try {
          await storage.deleteGridFSFile(uploadedGridFsId);
        } catch {
          // Best-effort cleanup of orphaned GridFS binary
        }
      }
      next(err);
    }
  };

  const listDocuments = async (req, res, next) => {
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

      if (typeof req.query.type === "string" && req.query.type.trim() !== "") {
        const docType = req.query.type.trim().toLowerCase();
        if (!VALID_DOCUMENT_TYPES.has(docType)) {
          return next(new AppError("Invalid document type", 400, "INVALID_FILTER"));
        }
        filter.type = docType;
      }

      const [documents, total] = await Promise.all([
        DocumentModel.find(filter)
          .populate("product", "name category brand")
          .sort({ uploadedAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        DocumentModel.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          documents,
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

  const getDocumentsByProduct = async (req, res, next) => {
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

      const documents = await DocumentModel.find({
        user: userId,
        product: productId,
      })
        .sort({ uploadedAt: -1 })
        .lean();

      res.status(200).json({ success: true, data: { documents } });
    } catch (err) {
      next(err);
    }
  };

  const getDocumentById = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      const document = await DocumentModel.findOne({ _id: id, user: userId })
        .populate("product", "name category brand")
        .lean();

      if (!document) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      res.status(200).json({ success: true, data: { document } });
    } catch (err) {
      next(err);
    }
  };

  const updateDocument = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      const existing = await DocumentModel.findOne({ _id: id, user: userId });
      if (!existing) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      const body = req.body || {};
      if (body.title !== undefined) {
        if (typeof body.title !== "string" || body.title.trim() === "") {
          return next(
            new AppError("Document title cannot be empty", 422, "VALIDATION_ERROR")
          );
        }
        existing.title = body.title.trim().slice(0, 200);
      }

      if (body.type !== undefined) {
        const docType = String(body.type).trim().toLowerCase();
        if (!VALID_DOCUMENT_TYPES.has(docType)) {
          return next(new AppError("Invalid document type", 422, "VALIDATION_ERROR"));
        }
        existing.type = docType;
      }

      if (body.productId !== undefined) {
        if (body.productId === null || body.productId === "") {
          existing.product = null;
        } else {
          if (!mongoose.Types.ObjectId.isValid(body.productId)) {
            return next(
              new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
            );
          }
          const product = await ProductModel.findOne({
            _id: body.productId,
            user: userId,
          })
            .select("_id")
            .lean();
          if (!product) {
            return next(
              new AppError("Associated product not found", 404, "PRODUCT_NOT_FOUND")
            );
          }
          existing.product = product._id;
        }
      }

      await existing.save();
      res.status(200).json({ success: true, data: { document: existing } });
    } catch (err) {
      next(err);
    }
  };

  const downloadDocument = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      const document = await DocumentModel.findOne({ _id: id, user: userId }).lean();
      if (!document) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      if (!document.gridfsFileId) {
        return next(
          new AppError(
            "Document binary is not stored in GridFS",
            404,
            "FILE_CONTENT_UNAVAILABLE"
          )
        );
      }

      const stream = storage.openGridFSDownloadStream(document.gridfsFileId);
      const safeName = (document.fileName || "document").replace(/["\r\n]/g, "_");

      stream.once("file", () => {
        res.setHeader("Content-Type", document.mimeType || "application/octet-stream");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${safeName}"`
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
      });

      stream.once("error", (err) => {
        if (!res.headersSent) {
          if (err && /FileNotFound/i.test(err.message || "")) {
            return next(
              new AppError("Document file not found in storage", 404, "NOT_FOUND")
            );
          }
          return next(err);
        }
        res.destroy(err);
      });

      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  };

  const deleteDocument = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      const deleted = await DocumentModel.findOneAndDelete({
        _id: id,
        user: userId,
      });

      if (!deleted) {
        return next(new AppError("Document not found", 404, "NOT_FOUND"));
      }

      if (deleted.gridfsFileId) {
        await storage.deleteGridFSFile(deleted.gridfsFileId);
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
    uploadDocument,
    listDocuments,
    getDocumentsByProduct,
    getDocumentById,
    updateDocument,
    downloadDocument,
    deleteDocument,
  };
};

module.exports = { createDocumentController };
