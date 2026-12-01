const { Readable } = require("stream");
const mongoose = require("mongoose");
const AppError = require("../utils/AppError");

const BUCKET_NAME = "documents";

const getGridFSBucket = () => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new AppError(
      "Document storage service is temporarily unavailable",
      503,
      "STORAGE_UNAVAILABLE"
    );
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: BUCKET_NAME,
  });
};

/**
 * Streams a Buffer into MongoDB GridFS and returns the stored file metadata.
 */
const uploadBufferToGridFS = ({ buffer, filename, contentType, metadata = {} }) =>
  new Promise((resolve, reject) => {
    let bucket;
    try {
      bucket = getGridFSBucket();
    } catch (err) {
      reject(err);
      return;
    }

    const uploadStream = bucket.openUploadStream(filename, {
      contentType,
      metadata,
    });

    const readable = Readable.from(buffer);

    uploadStream.once("error", (err) => reject(err));
    uploadStream.once("finish", () => {
      resolve({
        fileId: uploadStream.id,
        filename,
        contentType,
        length: buffer.length,
      });
    });

    readable.on("error", (err) => {
      uploadStream.destroy(err);
      reject(err);
    });

    readable.pipe(uploadStream);
  });

/**
 * Opens a GridFS download stream for the given ObjectId.
 */
const openGridFSDownloadStream = (fileId) => {
  const bucket = getGridFSBucket();
  const objectId =
    fileId instanceof mongoose.Types.ObjectId
      ? fileId
      : new mongoose.Types.ObjectId(fileId);
  return bucket.openDownloadStream(objectId);
};

/**
 * Reads a GridFS file into a Buffer (bounded by MAX_UPLOAD_SIZE_BYTES).
 */
const readGridFSToBuffer = (fileId) =>
  new Promise((resolve, reject) => {
    let stream;
    try {
      stream = openGridFSDownloadStream(fileId);
    } catch (err) {
      reject(err);
      return;
    }
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.once("error", reject);
    stream.once("end", () => resolve(Buffer.concat(chunks)));
  });

/**
 * Deletes a file from GridFS by ObjectId. Ignores FileNotFound errors.
 */
const deleteGridFSFile = async (fileId) => {
  if (!fileId) return;
  const bucket = getGridFSBucket();
  const objectId =
    fileId instanceof mongoose.Types.ObjectId
      ? fileId
      : new mongoose.Types.ObjectId(fileId);
  try {
    await bucket.delete(objectId);
  } catch (err) {
    if (err && /FileNotFound/i.test(err.message || "")) {
      return;
    }
    throw err;
  }
};

module.exports = {
  BUCKET_NAME,
  getGridFSBucket,
  uploadBufferToGridFS,
  openGridFSDownloadStream,
  readGridFSToBuffer,
  deleteGridFSFile,
};
