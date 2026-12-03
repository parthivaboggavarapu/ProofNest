const mongoose = require("mongoose");
const { Document, Product, Repair, UserAiCredential } = require("../models");
const AppError = require("../utils/AppError");
const { validateUploadedFile } = require("../utils/fileValidation");
const { decryptSecret } = require("../utils/encryption");
const gridfsService = require("../services/gridfsService");
const { retrieveUserRagContext } = require("../services/ragRetrievalService");

const MAX_CHAT_MESSAGE_CHARS = 2000;
const MAX_HISTORY_ITEMS = 10;
const MAX_CONTEXT_TEXT_CHARS = 8000;
const MAX_CHAT_PRODUCTS = 100;

const formatDateInTimezone = (dateValue, timeZone) => {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
};

const diffDaysCalendar = (fromDateStr, toDateStr) => {
  if (!fromDateStr || !toDateStr) return null;
  const [fy, fm, fd] = fromDateStr.split("-").map(Number);
  const [ty, tm, td] = toDateStr.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
};

const buildUserProductPortfolioContext = async (ProductModel, userId, RepairModel = Repair) => {
  const timeZone = process.env.APP_TIMEZONE || "Asia/Kolkata";
  const todayStr = formatDateInTimezone(new Date(), timeZone);
  const [rawProducts, rawRepairs] = await Promise.all([
    ProductModel.find({ user: userId })
      .select("name brand model category purchaseDate purchasePrice warrantyExpiry status notes")
      .sort({ createdAt: -1 })
      .lean(),
    RepairModel && typeof RepairModel.find === "function"
      ? RepairModel.find({ user: userId })
          .select("product issue repairCost repairDate status notes")
          .sort({ repairDate: -1, createdAt: -1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const repairsByProduct = new Map();
  let totalRepairCost = 0;
  for (const r of rawRepairs || []) {
    const pid = r.product ? r.product.toString() : null;
    const cost =
      typeof r.repairCost === "number" && Number.isFinite(r.repairCost) ? r.repairCost : 0;
    totalRepairCost += cost;
    if (pid) {
      if (!repairsByProduct.has(pid)) repairsByProduct.set(pid, []);
      repairsByProduct.get(pid).push({
        issue: r.issue,
        repairCost: cost,
        repairDate: formatDateInTimezone(r.repairDate, timeZone),
        status: r.status || "requested",
        notes: r.notes || null,
      });
    }
  }

  let totalPurchaseValue = 0;
  let activeWarrantiesCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let noWarrantyCount = 0;
  let closestUpcomingExpiry = null;

  const allProducts = rawProducts.map((p) => {
    const purchaseDate = formatDateInTimezone(p.purchaseDate, timeZone);
    const warrantyExpiry = formatDateInTimezone(p.warrantyExpiry, timeZone);
    const daysRemaining = warrantyExpiry ? diffDaysCalendar(todayStr, warrantyExpiry) : null;

    let warrantyStatus = "no_warranty";
    if (daysRemaining !== null) {
      if (daysRemaining < 0) {
        warrantyStatus = "expired";
        expiredCount += 1;
      } else if (daysRemaining <= 30) {
        warrantyStatus = "expiring_soon";
        activeWarrantiesCount += 1;
        expiringSoonCount += 1;
      } else {
        warrantyStatus = "active";
        activeWarrantiesCount += 1;
      }

      if (
        daysRemaining >= 0 &&
        (!closestUpcomingExpiry || daysRemaining < closestUpcomingExpiry.daysRemaining)
      ) {
        closestUpcomingExpiry = {
          productName: p.name,
          warrantyExpiry,
          daysRemaining,
        };
      }
    } else {
      noWarrantyCount += 1;
    }

    const purchasePrice =
      typeof p.purchasePrice === "number" && Number.isFinite(p.purchasePrice)
        ? p.purchasePrice
        : null;
    if (purchasePrice !== null) {
      totalPurchaseValue += purchasePrice;
    }

    const productIdStr = p._id.toString();
    const productRepairs = repairsByProduct.get(productIdStr) || [];
    const productRepairCost =
      Math.round(productRepairs.reduce((sum, r) => sum + r.repairCost, 0) * 100) / 100;

    return {
      id: productIdStr,
      name: p.name,
      brand: p.brand || null,
      model: p.model || null,
      category: p.category || null,
      purchaseDate,
      purchasePrice,
      warrantyExpiry,
      warrantyStatus,
      daysRemaining,
      status: p.status || null,
      notes: p.notes || null,
      repairCount: productRepairs.length,
      totalRepairCost: productRepairCost,
      repairs: productRepairs.slice(0, 10),
    };
  });

  const products = allProducts.slice(0, MAX_CHAT_PRODUCTS);
  const roundedPurchase = Math.round(totalPurchaseValue * 100) / 100;
  const roundedRepairs = Math.round(totalRepairCost * 100) / 100;

  return {
    products,
    summary: {
      totalProducts: allProducts.length,
      includedProductsCount: products.length,
      productsTruncated: allProducts.length > MAX_CHAT_PRODUCTS,
      totalPurchaseValue: roundedPurchase,
      totalRepairsCount: (rawRepairs || []).length,
      totalRepairCost: roundedRepairs,
      totalCombinedCost: Math.round((roundedPurchase + roundedRepairs) * 100) / 100,
      activeWarrantiesCount,
      expiringSoonCount,
      expiredCount,
      noWarrantyCount,
      closestUpcomingExpiry,
      asOfDate: todayStr,
      timeZone,
    },
  };
};

const createAiController = ({
  aiClient,
  DocumentModel = Document,
  ProductModel = Product,
  RepairModel = Repair,
  CredentialModel = UserAiCredential,
  encryptionKey = process.env.USER_AI_KEY_ENCRYPTION_KEY,
  ocrEnabled,
  storage = gridfsService,
}) => {
  const isOcrEnabled =
    typeof ocrEnabled === "boolean"
      ? ocrEnabled
      : process.env.ENABLE_OCR === "true" ||
        (process.env.NODE_ENV === "test" && process.env.ENABLE_OCR !== "false");
  const getUserOpenRouterKey = async (userId) => {
    const cred = await CredentialModel.findOne({
      user: userId,
      provider: "openrouter",
    }).select("+encryptedApiKey +iv +authTag +keyVersion");

    if (!cred) {
      return null;
    }
    return decryptSecret(cred, encryptionKey || process.env.USER_AI_KEY_ENCRYPTION_KEY);
  };
  const resolveFileInput = async (req) => {
    const userId = req.session.userId;

    if (req.file) {
      const validation = validateUploadedFile(req.file);
      if (!validation.valid) {
        throw new AppError(validation.error, 422, "INVALID_FILE");
      }
      return {
        buffer: req.file.buffer,
        filename: validation.sanitizedName,
        mimeType: validation.detectedMime,
        document: null,
      };
    }

    const documentId = req.body && req.body.documentId;
    if (documentId) {
      if (!mongoose.Types.ObjectId.isValid(documentId)) {
        throw new AppError("Document not found", 404, "NOT_FOUND");
      }
      const doc = await DocumentModel.findOne({ _id: documentId, user: userId });
      if (!doc) {
        throw new AppError("Document not found", 404, "NOT_FOUND");
      }
      if (!doc.gridfsFileId) {
        throw new AppError(
          "Document binary is not available in GridFS",
          404,
          "FILE_CONTENT_UNAVAILABLE"
        );
      }
      const buffer = await storage.readGridFSToBuffer(doc.gridfsFileId);
      return {
        buffer,
        filename: doc.fileName || "document",
        mimeType: doc.mimeType || "application/pdf",
        document: doc,
      };
    }

    return null;
  };

  const extractDocument = async (req, res, next) => {
    try {
      if (!isOcrEnabled) {
        return next(
          new AppError(
            "Invoice OCR is temporarily unavailable. Please enter product details manually.",
            503,
            "OCR_DISABLED"
          )
        );
      }

      const resolved = await resolveFileInput(req);
      if (!resolved) {
        return next(
          new AppError(
            "Provide either an uploaded file or a valid documentId",
            400,
            "FILE_OR_DOCUMENT_REQUIRED"
          )
        );
      }

      const documentType =
        req.body && typeof req.body.documentType === "string"
          ? req.body.documentType
          : undefined;

      const userOpenRouterKey = await getUserOpenRouterKey(req.session.userId);

      const aiResult = await aiClient.extractDocument({
        buffer: resolved.buffer,
        filename: resolved.filename,
        mimeType: resolved.mimeType,
        documentType,
        userOpenRouterKey,
      });

      if (resolved.document && aiResult && aiResult.success) {
        const extractedText =
          typeof aiResult.full_text === "string" && aiResult.full_text.trim() !== ""
            ? aiResult.full_text
            : typeof aiResult.raw_text === "string" && aiResult.raw_text.trim() !== ""
            ? aiResult.raw_text
            : null;

        if (extractedText !== null) {
          resolved.document.extractedText = extractedText.slice(0, 50000);
        }

        if (
          aiResult.extracted_data &&
          typeof aiResult.extracted_data === "object" &&
          Object.keys(aiResult.extracted_data).length > 0
        ) {
          resolved.document.extractedData = aiResult.extracted_data;
        }

        if (extractedText !== null || (aiResult.extracted_data && Object.keys(aiResult.extracted_data).length > 0)) {
          await resolved.document.save();
        }
      }

      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  const classifyDocument = async (req, res, next) => {
    try {
      const userOpenRouterKey = await getUserOpenRouterKey(req.session.userId);
      const resolved = await resolveFileInput(req);
      if (resolved) {
        const aiResult = await aiClient.classifyDocument({
          buffer: resolved.buffer,
          filename: resolved.filename,
          mimeType: resolved.mimeType,
          userOpenRouterKey,
        });
        return res.status(200).json({ success: true, data: aiResult });
      }

      const text = req.body && typeof req.body.text === "string" ? req.body.text.trim() : "";
      if (!text) {
        return next(
          new AppError(
            "Provide an uploaded file, documentId, or non-empty text",
            400,
            "INPUT_REQUIRED"
          )
        );
      }

      const aiResult = await aiClient.classifyDocument({
        text: text.slice(0, 20000),
        userOpenRouterKey,
      });
      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  const validateExtractedData = async (req, res, next) => {
    try {
      const body = req.body || {};
      const documentType = body.document_type || body.documentType;
      const data = body.data;

      if (!documentType || !data || typeof data !== "object") {
        return next(
          new AppError(
            "document_type and data object are required",
            422,
            "VALIDATION_ERROR"
          )
        );
      }

      const aiResult = await aiClient.validateData({ documentType, data });
      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  const chat = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const body = req.body || {};

      if (typeof body.message !== "string" || body.message.trim() === "") {
        return next(
          new AppError("A non-empty message is required", 422, "VALIDATION_ERROR")
        );
      }

      const userOpenRouterKey = await getUserOpenRouterKey(userId);
      if (!userOpenRouterKey) {
        return next(
          new AppError(
            "Add your own OpenRouter API key in Settings to use ProofNest AI Chat.",
            403,
            "AI_KEY_REQUIRED"
          )
        );
      }

      const message = body.message.trim().slice(0, MAX_CHAT_MESSAGE_CHARS);

      const history = Array.isArray(body.history)
        ? body.history
            .slice(-MAX_HISTORY_ITEMS)
            .filter(
              (item) =>
                item &&
                (item.role === "user" || item.role === "assistant") &&
                typeof item.content === "string" &&
                item.content.trim() !== ""
            )
            .map((item) => ({
              role: item.role,
              content: item.content.trim().slice(0, MAX_CHAT_MESSAGE_CHARS),
            }))
        : [];

      // Never trust client-supplied document_context. Build RAG context strictly from verified DB ownership.
      let focusedDocument = null;
      let focusedProductId = null;

      if (body.documentId) {
        if (!mongoose.Types.ObjectId.isValid(body.documentId)) {
          return next(new AppError("Document not found", 404, "NOT_FOUND"));
        }
        const doc = await DocumentModel.findOne({
          _id: body.documentId,
          user: userId,
        })
          .populate("product", "name brand model category purchaseDate warrantyExpiry status")
          .lean();

        if (!doc) {
          return next(new AppError("Document not found", 404, "NOT_FOUND"));
        }
        focusedDocument = doc;
        if (doc.product && doc.product._id) {
          focusedProductId = doc.product._id.toString();
        }
      } else if (body.productId) {
        if (!mongoose.Types.ObjectId.isValid(body.productId)) {
          return next(new AppError("Product not found", 404, "NOT_FOUND"));
        }
        const product = await ProductModel.findOne({
          _id: body.productId,
          user: userId,
        }).lean();

        if (!product) {
          return next(new AppError("Product not found", 404, "NOT_FOUND"));
        }
        focusedProductId = product._id.toString();
      }

      const ragContext = await retrieveUserRagContext({
        userId,
        message,
        history,
        focusedProductId,
        focusedDocumentId: focusedDocument ? focusedDocument._id.toString() : null,
        ocrEnabled: isOcrEnabled,
        ProductModel,
        RepairModel,
        DocumentModel,
      });

      let verifiedContext = {
        ...ragContext,
      };

      if (focusedDocument) {
        verifiedContext = {
          ...verifiedContext,
          documentId: focusedDocument._id.toString(),
          title: focusedDocument.title,
          type: focusedDocument.type,
          fileName: focusedDocument.fileName,
          extractedData: focusedDocument.extractedData || null,
          extractedText: focusedDocument.extractedText
            ? focusedDocument.extractedText.slice(0, MAX_CONTEXT_TEXT_CHARS)
            : "",
          product: focusedDocument.product || null,
        };
      } else if (focusedProductId) {
        const focusedProduct = ragContext.products.find((p) => p.id === focusedProductId) || null;
        const relatedDocs = await DocumentModel.find({
          user: userId,
          product: focusedProductId,
        })
          .select("title type fileName extractedData")
          .limit(10)
          .lean();

        verifiedContext = {
          ...verifiedContext,
          product: focusedProduct,
          documents: ragContext.documents.length > 0 ? ragContext.documents : relatedDocs,
        };
      }

      const aiResult = await aiClient.chat({
        message,
        documentContext: verifiedContext,
        history,
        conversationId:
          typeof body.conversation_id === "string"
            ? body.conversation_id.slice(0, 100)
            : undefined,
        userOpenRouterKey,
      });

      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  const generateEmbeddings = async (req, res, next) => {
    try {
      const texts = req.body && req.body.texts;
      if (!Array.isArray(texts) || texts.length === 0 || texts.length > 50) {
        return next(
          new AppError(
            "texts must be a non-empty array of up to 50 strings",
            422,
            "VALIDATION_ERROR"
          )
        );
      }
      const userOpenRouterKey = await getUserOpenRouterKey(req.session.userId);
      if (!userOpenRouterKey) {
        return next(
          new AppError(
            "Add your own OpenRouter API key in Settings to generate embeddings.",
            403,
            "AI_KEY_REQUIRED"
          )
        );
      }
      const aiResult = await aiClient.generateEmbeddings({ texts, userOpenRouterKey });
      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  const searchSimilar = async (req, res, next) => {
    try {
      const body = req.body || {};
      if (typeof body.query !== "string" || body.query.trim() === "") {
        return next(new AppError("query is required", 422, "VALIDATION_ERROR"));
      }
      if (!Array.isArray(body.documents) || body.documents.length === 0) {
        return next(
          new AppError("documents must be a non-empty array", 422, "VALIDATION_ERROR")
        );
      }
      const userOpenRouterKey = await getUserOpenRouterKey(req.session.userId);
      if (!userOpenRouterKey) {
        return next(
          new AppError(
            "Add your own OpenRouter API key in Settings to run semantic search.",
            403,
            "AI_KEY_REQUIRED"
          )
        );
      }
      const aiResult = await aiClient.searchSimilar({
        query: body.query.trim(),
        documents: body.documents,
        topK: body.top_k || body.topK || 5,
        userOpenRouterKey,
      });
      res.status(200).json({ success: true, data: aiResult });
    } catch (err) {
      next(err);
    }
  };

  return {
    extractDocument,
    classifyDocument,
    validateExtractedData,
    chat,
    generateEmbeddings,
    searchSimilar,
  };
};

module.exports = { createAiController, buildUserProductPortfolioContext };
