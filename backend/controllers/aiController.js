const mongoose = require("mongoose");
const { Document, Product, UserAiCredential } = require("../models");
const AppError = require("../utils/AppError");
const { validateUploadedFile } = require("../utils/fileValidation");
const { decryptSecret } = require("../utils/encryption");
const gridfsService = require("../services/gridfsService");

const MAX_CHAT_MESSAGE_CHARS = 2000;
const MAX_HISTORY_ITEMS = 10;
const MAX_CONTEXT_TEXT_CHARS = 8000;

const createAiController = ({
  aiClient,
  DocumentModel = Document,
  ProductModel = Product,
  CredentialModel = UserAiCredential,
  encryptionKey = process.env.USER_AI_KEY_ENCRYPTION_KEY,
  storage = gridfsService,
}) => {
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

      // Never trust client-supplied document_context. Build context strictly from verified DB ownership.
      let verifiedContext = null;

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

        verifiedContext = {
          documentId: doc._id.toString(),
          title: doc.title,
          type: doc.type,
          fileName: doc.fileName,
          extractedData: doc.extractedData || null,
          extractedText: doc.extractedText
            ? doc.extractedText.slice(0, MAX_CONTEXT_TEXT_CHARS)
            : "",
          product: doc.product || null,
        };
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

        const relatedDocs = await DocumentModel.find({
          user: userId,
          product: product._id,
        })
          .select("title type fileName extractedData")
          .limit(10)
          .lean();

        verifiedContext = {
          product: {
            id: product._id.toString(),
            name: product.name,
            brand: product.brand,
            model: product.model,
            category: product.category,
            purchaseDate: product.purchaseDate,
            warrantyExpiry: product.warrantyExpiry,
            status: product.status,
          },
          documents: relatedDocs,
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

module.exports = { createAiController };
