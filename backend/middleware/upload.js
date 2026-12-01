const multer = require("multer");
const AppError = require("../utils/AppError");
const { MAX_UPLOAD_SIZE_BYTES } = require("../utils/fileValidation");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
    files: 1,
  },
});

/**
 * Wraps multer single-file middleware so upload errors map to AppError cleanly.
 */
const singleFileUpload = (fieldName = "file") => (req, res, next) => {
  upload.single(fieldName)(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return next(
          new AppError(
            "File size exceeds the 10 MB maximum upload limit",
            413,
            "FILE_TOO_LARGE"
          )
        );
      }
      return next(new AppError(err.message, 400, "UPLOAD_ERROR"));
    }
    return next(err);
  });
};

module.exports = { singleFileUpload };
