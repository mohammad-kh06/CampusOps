const express = require("express");
const pool = require("../../config/db");
const { authenticate, authorize } = require("../../middleware/auth");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_URGENCY = new Set(["LOW", "MEDIUM", "HIGH", "SAFETY_CRITICAL"]);

// GET /api/requests/mine - requester sees only their own requests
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
         a.asset_name
       FROM service_requests sr
       JOIN rooms r ON r.room_id = sr.room_id
       JOIN campus_buildings cb ON cb.building_id = r.building_id
       LEFT JOIN assets a ON a.asset_id = sr.asset_id
       WHERE sr.requester_id = $1
       ORDER BY sr.submitted_at DESC`,
      [req.user.user_id],
    );

    return res.json({ requests: result.rows });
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
           a.asset_name
         FROM service_requests sr
         JOIN rooms r ON r.room_id = sr.room_id
         JOIN campus_buildings cb ON cb.building_id = r.building_id
         LEFT JOIN assets a ON a.asset_id = sr.asset_id
         WHERE sr.request_id = $1 ${ownerFilter}`,
        params,
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Service request not found." });
      }

      return res.json({ request: result.rows[0] });
    } catch (err) {
      console.error("Failed to fetch service request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/requests - submit a new service request
router.post("/", authenticate, authorize("REQUESTER"), async (req, res) => {
  const {
    room_id: roomId,
    asset_id: rawAssetId,
    issue_type: issueType,
    description,
    preferred_contact: preferredContact,
    urgency_level: urgencyLevel,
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
    return res
      .status(400)
      .json({ error: "Preferred contact is required (max 120 characters)." });
  }

  if (typeof urgencyLevel !== "string" || !ALLOWED_URGENCY.has(urgencyLevel)) {
    return res.status(400).json({
      error: "Urgency level must be LOW, MEDIUM, HIGH, or SAFETY_CRITICAL.",
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Confirm room exists and is active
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

    // Confirm optional asset exists, is active, and belongs to the selected room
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

    // Generate collision-free sequential code: REQ-YYYY-XXXX
    const year = new Date().getUTCFullYear();
    const prefix = `REQ-${year}-`;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [prefix]);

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
        }),
      ],
    );

    await client.query("COMMIT");
    return res.status(201).json({ request: created });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Failed to create service request:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  } finally {
    client.release();
  }
});

module.exports = router;
