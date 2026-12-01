const crypto = require("crypto");
const AppError = require("./AppError");

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const KEY_VERSION = 1;

const parseEncryptionKey = (hexKey) => {
  if (typeof hexKey !== "string" || !/^[0-9a-fA-F]{64}$/.test(hexKey.trim())) {
    throw new AppError(
      "AI credential encryption is not configured",
      503,
      "ENCRYPTION_NOT_CONFIGURED"
    );
  }
  return Buffer.from(hexKey.trim(), "hex");
};

const encryptSecret = (plaintext, hexKey = process.env.USER_AI_KEY_ENCRYPTION_KEY) => {
  if (typeof plaintext !== "string" || plaintext.trim() === "") {
    throw new AppError("API key cannot be empty", 422, "INVALID_API_KEY");
  }

  const key = parseEncryptionKey(hexKey);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedApiKey: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: KEY_VERSION,
  };
};

const decryptSecret = (
  { encryptedApiKey, iv, authTag },
  hexKey = process.env.USER_AI_KEY_ENCRYPTION_KEY
) => {
  const key = parseEncryptionKey(hexKey);

  if (!encryptedApiKey || !iv || !authTag) {
    throw new AppError(
      "Stored AI credential is malformed",
      500,
      "DECRYPTION_FAILED"
    );
  }

  try {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(authTag, "base64"));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedApiKey, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new AppError(
      "Unable to decrypt stored AI credential",
      500,
      "DECRYPTION_FAILED"
    );
  }
};

module.exports = {
  KEY_VERSION,
  parseEncryptionKey,
  encryptSecret,
  decryptSecret,
};
