const express = require("express");
const pool = require("../../config/db");
const { authenticate, authorize } = require("../../middleware/auth");
const {
  uploadPhotos,
  deleteUploadedFiles,
} = require("../../middleware/upload");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_URGENCY = new Set(["LOW", "MEDIUM", "HIGH", "SAFETY_CRITICAL"]);
const ALLOWED_STATUS = new Set([
  "SUBMITTED",
  "REVIEWED",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "REJECTED",
]);

function parseCaptions(rawCaptions, count) {
  if (count === 0 || rawCaptions === undefined || rawCaptions === null) {
    return [];
  }

  let list = [];
  if (Array.isArray(rawCaptions)) {
    list = rawCaptions;
  } else if (typeof rawCaptions === "string") {
    const trimmed = rawCaptions.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [trimmed];
      }
    } else {
      list = [trimmed];
    }
  }

  return Array.from({ length: count }, (_, idx) => {
    const val = list[idx];
    if (typeof val !== "string") return null;
    const cleaned = val.trim().slice(0, 250);
    return cleaned.length > 0 ? cleaned : null;
  });
}

async function attachPhotosToRequests(rows) {
  if (!rows || rows.length === 0) return [];

  const requestIds = [
    ...new Set(rows.map((r) => r.request_id).filter(Boolean)),
  ];
  const workOrderIds = [
    ...new Set(rows.map((r) => r.work_order_id).filter(Boolean)),
  ];

  const issueByReq = new Map();
  const completionByWo = new Map();
  const queries = [];

  if (requestIds.length > 0) {
    queries.push(
      pool
        .query(
          `SELECT
             photo_id,
             request_id,
             work_order_id,
             stage,
             mime_type,
             file_size_bytes,
             caption,
             captured_at
           FROM photo_evidence
           WHERE request_id = ANY($1::uuid[])
             AND stage = 'ISSUE_REPORT'
           ORDER BY captured_at ASC`,
          [requestIds],
        )
        .then((res) => {
          for (const p of res.rows) {
            const list = issueByReq.get(p.request_id) || [];
            list.push({ ...p, url: `/api/photos/${p.photo_id}` });
            issueByReq.set(p.request_id, list);
          }
        }),
    );
  }

  if (workOrderIds.length > 0) {
    queries.push(
      pool
        .query(
          `SELECT
             photo_id,
             request_id,
             work_order_id,
             stage,
             mime_type,
             file_size_bytes,
             caption,
             captured_at
           FROM photo_evidence
           WHERE work_order_id = ANY($1::uuid[])
             AND stage = 'COMPLETION_PROOF'
           ORDER BY captured_at ASC`,
          [workOrderIds],
        )
        .then((res) => {
          for (const p of res.rows) {
            const list = completionByWo.get(p.work_order_id) || [];
            list.push({ ...p, url: `/api/photos/${p.photo_id}` });
            completionByWo.set(p.work_order_id, list);
          }
        }),
    );
  }

  await Promise.all(queries);

  return rows.map((row) => ({
    ...row,
    issue_photos: issueByReq.get(row.request_id) || [],
    completion_photos: row.work_order_id
      ? completionByWo.get(row.work_order_id) || []
      : [],
  }));
}

// GET /api/requests - coordinator/manager/admin view of all service requests
router.get(
  "/",
  authenticate,
  authorize("COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const { status, urgency } = req.query;
      const conditions = [];
      const params = [];

      if (typeof status === "string" && status !== "ALL") {
        if (!ALLOWED_STATUS.has(status)) {
          return res.status(400).json({ error: "Invalid status filter." });
        }
        params.push(status);
        conditions.push(`sr.status = $${params.length}`);
      }

      if (typeof urgency === "string" && urgency !== "ALL") {
        if (!ALLOWED_URGENCY.has(urgency)) {
          return res.status(400).json({ error: "Invalid urgency filter." });
        }
        params.push(urgency);
        conditions.push(`sr.urgency_level = $${params.length}`);
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const result = await pool.query(
        `SELECT
           sr.request_id,
           sr.request_code,
           sr.requester_id,
           req_u.full_name AS requester_name,
           req_u.email AS requester_email,
           sr.issue_type,
           sr.description,
           sr.preferred_contact,
           sr.urgency_level,
           sr.status,
           sr.rejection_reason,
           sr.submitted_at,
           sr.updated_at,
           cb.building_code,
           cb.building_name,
           r.room_id,
           r.room_number,
           a.asset_id,
           a.asset_name,
           wo.work_order_id,
           wo.work_order_code,
           wo.status AS work_order_status,
           wo.technician_id,
           tech_u.full_name AS technician_name,
           wo.due_date,
           rf.confirmed AS feedback_confirmed,
           rf.rating AS feedback_rating,
           rf.comment AS feedback_comment,
           rf.submitted_at AS feedback_submitted_at
         FROM service_requests sr
         JOIN users req_u ON req_u.user_id = sr.requester_id
         JOIN rooms r ON r.room_id = sr.room_id
         JOIN campus_buildings cb ON cb.building_id = r.building_id
         LEFT JOIN assets a ON a.asset_id = sr.asset_id
         LEFT JOIN LATERAL (
           SELECT work_order_id, work_order_code, status, technician_id, due_date
           FROM work_orders
           WHERE request_id = sr.request_id
             AND status <> 'CANCELLED'
           ORDER BY created_at DESC
           LIMIT 1
         ) wo ON TRUE
         LEFT JOIN users tech_u ON tech_u.user_id = wo.technician_id
         LEFT JOIN repair_feedback rf ON rf.request_id = sr.request_id
         ${whereClause}
         ORDER BY
           CASE sr.urgency_level
             WHEN 'SAFETY_CRITICAL' THEN 1
             WHEN 'HIGH' THEN 2
             WHEN 'MEDIUM' THEN 3
             ELSE 4
           END,
           sr.submitted_at ASC`,
        params,
      );

      const requests = await attachPhotosToRequests(result.rows);
      return res.json({ requests });
    } catch (err) {
      console.error("Failed to list all requests:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// GET /api/requests/mine - requester sees only their own requests + latest work order & feedback
router.get("/mine", authenticate, authorize("REQUESTER"), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         sr.request_id,
         sr.request_code,
         sr.issue_type,
         sr.description,
         sr.preferred_contact,
         sr.urgency_level,
         sr.status,
         sr.rejection_reason,
         sr.submitted_at,
         sr.updated_at,
         cb.building_code,
         cb.building_name,
         r.room_id,
         r.room_number,
         a.asset_id,
         a.asset_name,
         wo.work_order_id,
         wo.work_order_code,
         wo.status AS work_order_status,
         wo.repair_notes,
         wo.completed_at,
         tech_u.full_name AS technician_name,
         rf.feedback_id,
         rf.confirmed AS feedback_confirmed,
         rf.rating AS feedback_rating,
         rf.comment AS feedback_comment,
         rf.submitted_at AS feedback_submitted_at
       FROM service_requests sr
       JOIN rooms r ON r.room_id = sr.room_id
       JOIN campus_buildings cb ON cb.building_id = r.building_id
       LEFT JOIN assets a ON a.asset_id = sr.asset_id
       LEFT JOIN LATERAL (
         SELECT
           work_order_id,
           work_order_code,
           status,
           repair_notes,
           completed_at,
           technician_id
         FROM work_orders
         WHERE request_id = sr.request_id
           AND status <> 'CANCELLED'
         ORDER BY created_at DESC
         LIMIT 1
       ) wo ON TRUE
       LEFT JOIN users tech_u ON tech_u.user_id = wo.technician_id
       LEFT JOIN repair_feedback rf ON rf.request_id = sr.request_id
       WHERE sr.requester_id = $1
       ORDER BY sr.submitted_at DESC`,
      [req.user.user_id],
    );

    const requests = await attachPhotosToRequests(result.rows);
    return res.json({ requests });
  } catch (err) {
    console.error("Failed to list requester tickets:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/requests/:id - view a single request (requesters restricted to own rows)
router.get(
  "/:id",
  authenticate,
  authorize("REQUESTER", "COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!UUID_REGEX.test(id)) {
        return res.status(400).json({ error: "Invalid request ID." });
      }

      const params = [id];
      let ownerFilter = "";

      if (req.user.role === "REQUESTER") {
        params.push(req.user.user_id);
        ownerFilter = "AND sr.requester_id = $2";
      }

      const result = await pool.query(
        `SELECT
           sr.request_id,
           sr.request_code,
           sr.requester_id,
           sr.issue_type,
           sr.description,
           sr.preferred_contact,
           sr.urgency_level,
           sr.status,
           sr.rejection_reason,
           sr.submitted_at,
           sr.updated_at,
           cb.building_code,
           cb.building_name,
           r.room_id,
           r.room_number,
           a.asset_id,
           a.asset_name,
           wo.work_order_id,
           wo.work_order_code,
           wo.status AS work_order_status,
           wo.repair_notes,
           wo.completed_at,
           tech_u.full_name AS technician_name,
           rf.feedback_id,
           rf.confirmed AS feedback_confirmed,
           rf.rating AS feedback_rating,
           rf.comment AS feedback_comment,
           rf.submitted_at AS feedback_submitted_at
         FROM service_requests sr
         JOIN rooms r ON r.room_id = sr.room_id
         JOIN campus_buildings cb ON cb.building_id = r.building_id
         LEFT JOIN assets a ON a.asset_id = sr.asset_id
         LEFT JOIN LATERAL (
           SELECT
             work_order_id,
             work_order_code,
             status,
             repair_notes,
             completed_at,
             technician_id
           FROM work_orders
           WHERE request_id = sr.request_id
             AND status <> 'CANCELLED'
           ORDER BY created_at DESC
           LIMIT 1
         ) wo ON TRUE
         LEFT JOIN users tech_u ON tech_u.user_id = wo.technician_id
         LEFT JOIN repair_feedback rf ON rf.request_id = sr.request_id
         WHERE sr.request_id = $1 ${ownerFilter}`,
        params,
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Service request not found." });
      }

      const [requestWithPhotos] = await attachPhotosToRequests(result.rows);
      return res.json({ request: requestWithPhotos });
    } catch (err) {
      console.error("Failed to fetch service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/requests/:id/verify - requester confirms fix (CLOSED) or reopens (IN_PROGRESS)
router.post(
  "/:id/verify",
  authenticate,
  authorize("REQUESTER"),
  async (req, res) => {
    const { id } = req.params;
    const {
      confirmed,
      rating: rawRating,
      comment: rawComment,
    } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid request ID." });
    }

    if (typeof confirmed !== "boolean") {
      return res.status(400).json({ error: "confirmed must be a boolean." });
    }

    let normalizedRating = null;
    if (rawRating !== undefined && rawRating !== null && rawRating !== "") {
      const parsed = Number(rawRating);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        return res.status(400).json({
          error: "Rating must be a whole number between 1 and 5.",
        });
      }
      normalizedRating = parsed;
    }

    let normalizedComment = null;
    if (rawComment !== undefined && rawComment !== null) {
      if (typeof rawComment !== "string" || rawComment.length > 2000) {
        return res.status(400).json({
          error: "Comment must be a string up to 2000 characters.",
        });
      }
      const trimmed = rawComment.trim();
      normalizedComment = trimmed.length > 0 ? trimmed : null;
    }

    if (!confirmed && !normalizedComment) {
      return res.status(400).json({
        error:
          "A comment explaining what still needs attention is required to reopen this request.",
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const reqRes = await client.query(
        `SELECT request_id, request_code, requester_id, status
         FROM service_requests
         WHERE request_id = $1
         FOR UPDATE`,
        [id],
      );

      if (reqRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Service request not found." });
      }

      const serviceRequest = reqRes.rows[0];
      if (serviceRequest.requester_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res.status(403).json({
          error: "You can only verify your own service requests.",
        });
      }

      if (serviceRequest.status !== "PENDING_VERIFICATION") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Only PENDING_VERIFICATION requests can be verified (current status: ${serviceRequest.status}).`,
        });
      }

      const woRes = await client.query(
        `SELECT work_order_id, work_order_code, status
         FROM work_orders
         WHERE request_id = $1
           AND status = 'PENDING_VERIFICATION'
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [id],
      );

      if (woRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error:
            "No work order awaiting verification was found for this request.",
        });
      }

      const workOrder = woRes.rows[0];

      const feedbackRes = await client.query(
        `INSERT INTO repair_feedback
           (request_id, confirmed, rating, comment, submitted_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (request_id)
         DO UPDATE SET
           confirmed = EXCLUDED.confirmed,
           rating = EXCLUDED.rating,
           comment = EXCLUDED.comment,
           submitted_at = NOW()
         RETURNING feedback_id, request_id, confirmed, rating, comment, submitted_at`,
        [id, confirmed, normalizedRating, normalizedComment],
      );

      const nextStatus = confirmed ? "CLOSED" : "IN_PROGRESS";

      await client.query(
        `UPDATE service_requests
         SET status = $1, updated_at = NOW()
         WHERE request_id = $2`,
        [nextStatus, id],
      );

      if (confirmed) {
        await client.query(
          `UPDATE work_orders
           SET status = 'CLOSED', updated_at = NOW()
           WHERE work_order_id = $1`,
          [workOrder.work_order_id],
        );

        await client.query(
          `UPDATE escalation_alerts
           SET is_cleared = TRUE, cleared_at = NOW()
           WHERE request_id = $1 AND is_cleared = FALSE`,
          [id],
        );
      } else {
        await client.query(
          `UPDATE work_orders
           SET status = 'IN_PROGRESS', completed_at = NULL, updated_at = NOW()
           WHERE work_order_id = $1`,
          [workOrder.work_order_id],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, $2, 'SERVICE_REQUEST', $3, $4::jsonb)`,
        [
          req.user.user_id,
          confirmed ? "REQUEST_VERIFIED_CLOSED" : "REQUEST_REOPENED",
          id,
          JSON.stringify({
            request_code: serviceRequest.request_code,
            work_order_code: workOrder.work_order_code,
            confirmed,
            rating: normalizedRating,
            comment: normalizedComment,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({
        request_id: id,
        request_code: serviceRequest.request_code,
        status: nextStatus,
        work_order_code: workOrder.work_order_code,
        feedback: feedbackRes.rows[0],
      });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to verify service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/requests/:id/review - mark a SUBMITTED request as REVIEWED
router.patch(
  "/:id/review",
  authenticate,
  authorize("COORDINATOR"),
  async (req, res) => {
    const { id } = req.params;
    const { urgency_level: rawUrgency } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid request ID." });
    }

    let nextUrgency = null;
    if (rawUrgency !== undefined && rawUrgency !== null && rawUrgency !== "") {
      if (typeof rawUrgency !== "string" || !ALLOWED_URGENCY.has(rawUrgency)) {
        return res.status(400).json({ error: "Invalid urgency level." });
      }
      nextUrgency = rawUrgency;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT request_id, request_code, status, urgency_level
         FROM service_requests
         WHERE request_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Service request not found." });
      }

      const existing = existingRes.rows[0];
      if (existing.status !== "SUBMITTED") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Only SUBMITTED requests can be marked as reviewed (current status: ${existing.status}).`,
        });
      }

      const updateRes = await client.query(
        `UPDATE service_requests
         SET
           status = 'REVIEWED',
           reviewed_by = $1,
           urgency_level = COALESCE($2, urgency_level),
           updated_at = NOW()
         WHERE request_id = $3
         RETURNING request_id, request_code, status, urgency_level, reviewed_by, updated_at`,
        [req.user.user_id, nextUrgency, id],
      );

      const updated = updateRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REQUEST_REVIEWED', 'SERVICE_REQUEST', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            request_code: updated.request_code,
            previous_urgency: existing.urgency_level,
            urgency_level: updated.urgency_level,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ request: updated });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to review service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/requests/:id/reject - reject a SUBMITTED or REVIEWED request with a reason
router.patch(
  "/:id/reject",
  authenticate,
  authorize("COORDINATOR"),
  async (req, res) => {
    const { id } = req.params;
    const { rejection_reason: rawReason } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid request ID." });
    }

    if (
      typeof rawReason !== "string" ||
      !rawReason.trim() ||
      rawReason.trim().length > 1000
    ) {
      return res.status(400).json({
        error: "A rejection reason is required (max 1000 characters).",
      });
    }

    const rejectionReason = rawReason.trim();

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT request_id, request_code, status
         FROM service_requests
         WHERE request_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Service request not found." });
      }

      const existing = existingRes.rows[0];
      if (!["SUBMITTED", "REVIEWED"].includes(existing.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Cannot reject a request with status ${existing.status}.`,
        });
      }

      const activeWoRes = await client.query(
        `SELECT work_order_id
         FROM work_orders
         WHERE request_id = $1 AND status NOT IN ('CLOSED', 'CANCELLED')
         LIMIT 1`,
        [id],
      );

      if (activeWoRes.rows.length > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error:
            "Cannot reject a request that already has an active work order.",
        });
      }

      const updateRes = await client.query(
        `UPDATE service_requests
         SET
           status = 'REJECTED',
           rejection_reason = $1,
           reviewed_by = $2,
           updated_at = NOW()
         WHERE request_id = $3
         RETURNING request_id, request_code, status, rejection_reason, reviewed_by, updated_at`,
        [rejectionReason, req.user.user_id, id],
      );

      await client.query(
        `UPDATE escalation_alerts
         SET is_cleared = TRUE, cleared_at = NOW()
         WHERE request_id = $1 AND is_cleared = FALSE`,
        [id],
      );

      const updated = updateRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REQUEST_REJECTED', 'SERVICE_REQUEST', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            request_code: updated.request_code,
            rejection_reason: rejectionReason,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ request: updated });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to reject service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// POST /api/requests - submit a new service request (JSON or multipart/form-data with optional photos)
router.post(
  "/",
  authenticate,
  authorize("REQUESTER"),
  uploadPhotos("photos", 5),
  async (req, res) => {
    let client = null;
    let committed = false;

    try {
      const {
        room_id: roomId,
        asset_id: rawAssetId,
        issue_type: issueType,
        description,
        preferred_contact: preferredContact,
        urgency_level: urgencyLevel,
        captions: rawCaptions,
      } = req.body || {};

      const assetId = rawAssetId ? String(rawAssetId).trim() : null;

      if (typeof roomId !== "string" || !UUID_REGEX.test(roomId)) {
        return res.status(400).json({ error: "Please select a valid room." });
      }

      if (assetId && !UUID_REGEX.test(assetId)) {
        return res.status(400).json({ error: "Please select a valid asset." });
      }

      if (
        typeof issueType !== "string" ||
        !issueType.trim() ||
        issueType.trim().length > 80
      ) {
        return res
          .status(400)
          .json({ error: "Issue type is required (max 80 characters)." });
      }

      if (
        typeof description !== "string" ||
        !description.trim() ||
        description.trim().length > 2000
      ) {
        return res
          .status(400)
          .json({ error: "Description is required (max 2000 characters)." });
      }

      if (
        typeof preferredContact !== "string" ||
        !preferredContact.trim() ||
        preferredContact.trim().length > 120
      ) {
        return res.status(400).json({
          error: "Preferred contact is required (max 120 characters).",
        });
      }

      if (
        typeof urgencyLevel !== "string" ||
        !ALLOWED_URGENCY.has(urgencyLevel)
      ) {
        return res.status(400).json({
          error: "Urgency level must be LOW, MEDIUM, HIGH, or SAFETY_CRITICAL.",
        });
      }

      client = await pool.connect();
      await client.query("BEGIN");

      const roomCheck = await client.query(
        "SELECT room_id FROM rooms WHERE room_id = $1 AND is_active = TRUE",
        [roomId],
      );
      if (roomCheck.rows.length === 0) {
        await client.query("ROLLBACK");
        return res
          .status(400)
          .json({ error: "Selected room does not exist or is inactive." });
      }

      if (assetId) {
        const assetCheck = await client.query(
          `SELECT asset_id
           FROM assets
           WHERE asset_id = $1 AND room_id = $2 AND is_active = TRUE`,
          [assetId, roomId],
        );
        if (assetCheck.rows.length === 0) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Selected asset does not match the chosen room.",
          });
        }
      }

      const year = new Date().getUTCFullYear();
      const prefix = `REQ-${year}-`;
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        prefix,
      ]);

      const seqRes = await client.query(
        `SELECT COALESCE(MAX(CAST(SPLIT_PART(request_code, '-', 3) AS INT)), 0) + 1 AS next_num
         FROM service_requests
         WHERE request_code ~ $1`,
        [`^REQ-${year}-[0-9]+$`],
      );
      const nextNum = String(seqRes.rows[0].next_num).padStart(4, "0");
      const requestCode = `${prefix}${nextNum}`;

      const insertRes = await client.query(
        `INSERT INTO service_requests
           (request_code, requester_id, room_id, asset_id, issue_type, description, preferred_contact, urgency_level, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SUBMITTED')
         RETURNING
           request_id,
           request_code,
           requester_id,
           room_id,
           asset_id,
           issue_type,
           description,
           preferred_contact,
           urgency_level,
           status,
           submitted_at,
           updated_at`,
        [
          requestCode,
          req.user.user_id,
          roomId,
          assetId,
          issueType.trim(),
          description.trim(),
          preferredContact.trim(),
          urgencyLevel,
        ],
      );

      const created = insertRes.rows[0];
      const files = Array.isArray(req.files) ? req.files : [];
      const captions = parseCaptions(rawCaptions, files.length);
      const insertedPhotos = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const photoRes = await client.query(
          `INSERT INTO photo_evidence
             (request_id, work_order_id, stage, storage_key, mime_type, file_size_bytes, caption)
           VALUES ($1, NULL, 'ISSUE_REPORT', $2, $3, $4, $5)
           RETURNING
             photo_id,
             request_id,
             work_order_id,
             stage,
             mime_type,
             file_size_bytes,
             caption,
             captured_at`,
          [
            created.request_id,
            file.filename,
            String(file.mimetype || "").toLowerCase(),
            file.size,
            captions[i] || null,
          ],
        );
        const photo = photoRes.rows[0];
        insertedPhotos.push({ ...photo, url: `/api/photos/${photo.photo_id}` });
      }

      if (urgencyLevel === "SAFETY_CRITICAL") {
        await client.query(
          `INSERT INTO escalation_alerts (request_id, reason, severity)
           VALUES ($1, $2, 'SAFETY_CRITICAL')`,
          [
            created.request_id,
            `Safety-critical request ${created.request_code} submitted and awaiting immediate review.`,
          ],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REQUEST_SUBMITTED', 'SERVICE_REQUEST', $2, $3::jsonb)`,
        [
          req.user.user_id,
          created.request_id,
          JSON.stringify({
            request_code: created.request_code,
            urgency_level: created.urgency_level,
            status: created.status,
            photo_count: insertedPhotos.length,
          }),
        ],
      );

      await client.query("COMMIT");
      committed = true;
      return res.status(201).json({
        request: {
          ...created,
          issue_photos: insertedPhotos,
          completion_photos: [],
        },
      });
    } catch (err) {
      if (client) {
        await client.query("ROLLBACK").catch(() => {});
      }
      console.error("Failed to create service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      if (client) client.release();
      if (!committed) deleteUploadedFiles(req.files);
    }
  },
);

module.exports = router;
