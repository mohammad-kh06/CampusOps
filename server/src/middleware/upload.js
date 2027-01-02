const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");

const UPLOAD_DIR = path.resolve(__dirname, "../../uploads");
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const MIME_TO_ALLOWED_EXTS = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function deleteUploadedFiles(items) {
  if (!Array.isArray(items)) return;

  for (const item of items) {
    const target =
      typeof item === "string"
        ? path.resolve(UPLOAD_DIR, path.basename(item))
        : item && typeof item.path === "string"
          ? path.resolve(item.path)
          : null;

    if (!target || !target.startsWith(UPLOAD_DIR + path.sep)) continue;

    try {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch (err) {
      console.error("Failed to remove uploaded file:", err.message);
    }
  }
}

function hasValidImageSignature(filePath, mimeType) {
  const fd = fs.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);

    if (mimeType === "image/jpeg") {
      return (
        bytesRead >= 3 &&
        header[0] === 0xff &&
        header[1] === 0xd8 &&
        header[2] === 0xff
      );
    }

    if (mimeType === "image/png") {
      return (
        bytesRead >= 8 &&
        header[0] === 0x89 &&
        header[1] === 0x50 &&
        header[2] === 0x4e &&
        header[3] === 0x47 &&
        header[4] === 0x0d &&
        header[5] === 0x0a &&
        header[6] === 0x1a &&
        header[7] === 0x0a
      );
    }

    if (mimeType === "image/webp") {
      return (
        bytesRead >= 12 &&
        header.toString("ascii", 0, 4) === "RIFF" &&
        header.toString("ascii", 8, 12) === "WEBP"
      );
    }

    return false;
  } finally {
    fs.closeSync(fd);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const mime = (file.mimetype || "").toLowerCase();
    const ext = MIME_TO_EXT[mime];
    if (!ext) {
      return cb(new Error("Only JPG, PNG, and WebP images are allowed."));
    }
    return cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const mime = (file.mimetype || "").toLowerCase();
  const ext = path.extname(file.originalname || "").toLowerCase();
  const allowedExts = MIME_TO_ALLOWED_EXTS[mime];

  if (!allowedExts || !allowedExts.includes(ext)) {
    return cb(new Error("Only JPG, PNG, and WebP images are allowed."));
  }
  return cb(null, true);
}

const multerInstance = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 5,
  },
});

function uploadPhotos(fieldName = "photos", maxCount = 5) {
  const handler = multerInstance.array(fieldName, maxCount);

  return (req, res, next) => {
    handler(req, res, (err) => {
      if (err) {
        deleteUploadedFiles(req.files);
        if (err.code === "LIMIT_FILE_SIZE") {
          return res
            .status(400)
            .json({ error: "Each photo must be 5 MB or smaller." });
        }
        if (err.code === "LIMIT_FILE_COUNT") {
          return res
            .status(400)
            .json({
              error: `You can upload up to ${maxCount} photos at a time.`,
            });
        }
        if (err instanceof multer.MulterError) {
          return res
            .status(400)
            .json({ error: "Invalid photo upload. Please try again." });
        }
        return res
          .status(400)
          .json({
            error: err.message || "Only JPG, PNG, and WebP images are allowed.",
          });
      }

      if (Array.isArray(req.files) && req.files.length > 0) {
        for (const file of req.files) {
          const mime = (file.mimetype || "").toLowerCase();
          let valid = false;
          try {
            valid = hasValidImageSignature(file.path, mime);
          } catch {
            valid = false;
          }
          if (!valid) {
            deleteUploadedFiles(req.files);
            return res.status(400).json({
              error:
                "Uploaded file content does not match a valid JPG, PNG, or WebP image.",
            });
          }
        }
      }

      return next();
    });
  };
}

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE_BYTES,
  uploadPhotos,
  deleteUploadedFiles,
};
