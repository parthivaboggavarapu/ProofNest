const path = require("path");

const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const EXTENSION_TO_MIME = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/**
 * Inspects file header magic bytes to determine the true file format.
 * @param {Buffer} buffer
 * @returns {string|null}
 */
const detectMimeFromMagicBytes = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
};

/**
 * Sanitizes a filename to prevent path traversal and unsafe characters.
 * @param {string} originalName
 * @returns {string}
 */
const sanitizeFileName = (originalName) => {
  const baseName = path.basename(String(originalName || "document"));
  const cleaned = baseName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "document").slice(0, 180);
};

/**
 * Validates an uploaded file's size, extension, declared MIME type, and magic bytes.
 * @param {{ originalname: string, mimetype?: string, buffer: Buffer, size?: number }} file
 * @returns {{ valid: boolean, detectedMime?: string, sanitizedName?: string, error?: string }}
 */
const validateUploadedFile = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { valid: false, error: "Uploaded file is empty" };
  }

  if (file.buffer.length > MAX_UPLOAD_SIZE_BYTES) {
    return { valid: false, error: "File size exceeds the 10 MB limit" };
  }

  const sanitizedName = sanitizeFileName(file.originalname);
  const ext = path.extname(sanitizedName).toLowerCase();
  const expectedMime = EXTENSION_TO_MIME[ext];
  if (!expectedMime) {
    return {
      valid: false,
      error: "Unsupported file extension. Allowed: .pdf, .jpg, .jpeg, .png, .webp",
    };
  }

  const detectedMime = detectMimeFromMagicBytes(file.buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
    return {
      valid: false,
      error: "File content signature does not match a supported PDF, JPEG, PNG, or WEBP file",
    };
  }

  if (detectedMime !== expectedMime) {
    return {
      valid: false,
      error: `File extension (${ext}) does not match actual file content (${detectedMime})`,
    };
  }

  if (
    file.mimetype &&
    file.mimetype !== "application/octet-stream" &&
    file.mimetype.toLowerCase() !== detectedMime
  ) {
    return {
      valid: false,
      error: `Declared MIME type (${file.mimetype}) does not match actual file content (${detectedMime})`,
    };
  }

  return { valid: true, detectedMime, sanitizedName };
};

module.exports = {
  MAX_UPLOAD_SIZE_BYTES,
  EXTENSION_TO_MIME,
  ALLOWED_MIME_TYPES,
  detectMimeFromMagicBytes,
  sanitizeFileName,
  validateUploadedFile,
};
