const path = require("path");
const fs = require("fs");
const express = require("express");
const pool = require("../../config/db");
const { authenticate } = require("../../middleware/auth");
const { UPLOAD_DIR } = require("../../middleware/upload");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/photos/:photoId - stream protected image evidence after role/ownership check
router.get("/:photoId", authenticate, async (req, res) => {
  const { photoId } = req.params;
  if (!UUID_REGEX.test(photoId)) {
    return res.status(400).json({ error: "Invalid photo ID." });
  }

  try {
    const result = await pool.query(
      `SELECT
         pe.photo_id,
         pe.request_id,
         pe.work_order_id,
         pe.stage,
         pe.storage_key,
         pe.mime_type,
         pe.file_size_bytes,
         pe.caption,
         pe.captured_at,
         sr.requester_id AS issue_requester_id,
         wo.technician_id AS wo_technician_id,
         wo_sr.requester_id AS wo_requester_id
       FROM photo_evidence pe
       LEFT JOIN service_requests sr ON sr.request_id = pe.request_id
       LEFT JOIN work_orders wo ON wo.work_order_id = pe.work_order_id
       LEFT JOIN service_requests wo_sr ON wo_sr.request_id = wo.request_id
       WHERE pe.photo_id = $1`,
      [photoId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Photo not found." });
    }

    const photo = result.rows[0];
    const role = req.user.role;
    let allowed = false;

    if (role === "COORDINATOR" || role === "MANAGER" || role === "ADMIN") {
      allowed = true;
    } else if (role === "REQUESTER") {
      const ownerId = photo.issue_requester_id || photo.wo_requester_id;
      allowed = ownerId === req.user.user_id;
    } else if (role === "TECHNICIAN") {
      if (photo.work_order_id) {
        allowed = photo.wo_technician_id === req.user.user_id;
      } else if (photo.request_id) {
        const assignRes = await pool.query(
          `SELECT 1
           FROM work_orders
           WHERE request_id = $1
             AND technician_id = $2
             AND status <> 'CANCELLED'
           LIMIT 1`,
          [photo.request_id, req.user.user_id],
        );
        allowed = assignRes.rows.length > 0;
      }
    }

    if (!allowed) {
      return res
        .status(403)
        .json({ error: "You do not have permission to view this photo." });
    }

    const safeFilename = path.basename(photo.storage_key);
    const absolutePath = path.resolve(UPLOAD_DIR, safeFilename);
    if (!absolutePath.startsWith(UPLOAD_DIR + path.sep)) {
      return res.status(400).json({ error: "Invalid photo path." });
    }

    if (!fs.existsSync(absolutePath)) {
      return res
        .status(404)
        .json({ error: "Photo file not found on the server." });
    }

    res.setHeader("Content-Type", photo.mime_type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);

    return res.sendFile(absolutePath, (err) => {
      if (err && !res.headersSent) {
        console.error("Failed to send photo:", err.message);
        res.status(500).json({ error: "Unable to read photo file." });
      }
    });
  } catch (err) {
    console.error("Failed to fetch photo:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

module.exports = router;
