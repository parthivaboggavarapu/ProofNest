const { UserAiCredential } = require("../models");
const AppError = require("../utils/AppError");
const { encryptSecret, decryptSecret } = require("../utils/encryption");

const PROVIDER = "openrouter";
const OPENROUTER_KEY_INFO_URL = "https://openrouter.ai/api/v1/key";

const validateOpenRouterKeyFormat = (apiKey) => {
  if (typeof apiKey !== "string") {
    return false;
  }
  const trimmed = apiKey.trim();
  if (trimmed.length < 16 || trimmed.length > 512) {
    return false;
  }
  if (/\s/.test(trimmed)) {
    return false;
  }
  return true;
};

const createAiCredentialController = ({
  CredentialModel = UserAiCredential,
  encryptionKey = process.env.USER_AI_KEY_ENCRYPTION_KEY,
  fetchImpl = globalThis.fetch,
} = {}) => {
  const getKey = () => encryptionKey || process.env.USER_AI_KEY_ENCRYPTION_KEY;

  const getOpenRouterStatus = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const cred = await CredentialModel.findOne({
        user: userId,
        provider: PROVIDER,
      })
        .select("provider lastFour updatedAt")
        .lean();

      res.status(200).json({
        success: true,
        data: {
          configured: Boolean(cred),
          provider: PROVIDER,
          maskedSuffix: cred ? cred.lastFour : null,
          updatedAt: cred ? cred.updatedAt : null,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const upsertOpenRouterKey = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const rawKey = req.body && req.body.apiKey;

      if (!validateOpenRouterKeyFormat(rawKey)) {
        return next(
          new AppError(
            "Please provide a valid OpenRouter API key",
            422,
            "INVALID_API_KEY",
            [{ field: "apiKey", message: "Invalid OpenRouter API key format" }]
          )
        );
      }

      const trimmedKey = rawKey.trim();
      const encrypted = encryptSecret(trimmedKey, getKey());
      const lastFour = trimmedKey.slice(-4);

      const saved = await CredentialModel.findOneAndUpdate(
        { user: userId, provider: PROVIDER },
        {
          $set: {
            encryptedApiKey: encrypted.encryptedApiKey,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            keyVersion: encrypted.keyVersion,
            lastFour,
          },
        },
        {
          upsert: true,
          returnDocument: "after",
          runValidators: true,
        }
      );

      res.status(200).json({
        success: true,
        data: {
          configured: true,
          provider: PROVIDER,
          maskedSuffix: saved.lastFour,
          updatedAt: saved.updatedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const deleteOpenRouterKey = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      await CredentialModel.findOneAndDelete({
        user: userId,
        provider: PROVIDER,
      });

      res.status(200).json({
        success: true,
        data: {
          configured: false,
          provider: PROVIDER,
          maskedSuffix: null,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const verifyOpenRouterKey = async (req, res, next) => {
    try {
      const userId = req.session.userId;
      let candidateKey = null;

      if (req.body && typeof req.body.apiKey === "string" && req.body.apiKey.trim() !== "") {
        if (!validateOpenRouterKeyFormat(req.body.apiKey)) {
          return next(
            new AppError("Invalid OpenRouter API key format", 422, "INVALID_API_KEY")
          );
        }
        candidateKey = req.body.apiKey.trim();
      } else {
        const cred = await CredentialModel.findOne({
          user: userId,
          provider: PROVIDER,
        }).select("+encryptedApiKey +iv +authTag +keyVersion");

        if (!cred) {
          return next(
            new AppError(
              "No OpenRouter API key is configured for your account",
              404,
              "AI_KEY_REQUIRED"
            )
          );
        }
        candidateKey = decryptSecret(cred, getKey());
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      try {
        const response = await fetchImpl(OPENROUTER_KEY_INFO_URL, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${candidateKey}`,
          },
          signal: controller.signal,
        });

        if (response.status === 200) {
          return res.status(200).json({
            success: true,
            data: {
              valid: true,
              verified: true,
              provider: PROVIDER,
              message: "OpenRouter API key verified successfully.",
            },
          });
        }

        if (response.status === 401 || response.status === 403) {
          return res.status(200).json({
            success: true,
            data: {
              valid: false,
              verified: true,
              provider: PROVIDER,
              message: "OpenRouter rejected this API key as invalid or revoked.",
            },
          });
        }

        return res.status(200).json({
          success: true,
          data: {
            valid: false,
            verified: false,
            provider: PROVIDER,
            message: `OpenRouter verification returned status ${response.status}; key could not be independently verified.`,
          },
        });
      } catch {
        return res.status(200).json({
          success: true,
          data: {
            valid: false,
            verified: false,
            provider: PROVIDER,
            message: "Unable to reach OpenRouter for verification; key was not independently validated.",
          },
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      next(err);
    }
  };

  return {
    getOpenRouterStatus,
    upsertOpenRouterKey,
    deleteOpenRouterKey,
    verifyOpenRouterKey,
  };
};

module.exports = { createAiCredentialController };
