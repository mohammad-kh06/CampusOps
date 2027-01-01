const express = require("express");
const pool = require("../../config/db");
const { authenticate, authorize } = require("../../middleware/auth");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_URGENCY = new Set(["LOW", "MEDIUM", "HIGH", "SAFETY_CRITICAL"]);
const ALLOWED_WO_STATUS = new Set([
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "CANCELLED",
]);

// GET /api/work-orders/technicians - active technicians with current workload
router.get(
  "/technicians",
  authenticate,
  authorize("COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           u.user_id,
           u.full_name,
           u.email,
           u.phone_number,
           t.skill,
           t.current_location,
           t.availability,
           COUNT(wo.work_order_id)::int AS active_job_count
         FROM technicians t
         JOIN users u ON u.user_id = t.user_id
         LEFT JOIN work_orders wo
           ON wo.technician_id = t.user_id
          AND wo.status IN ('ASSIGNED', 'IN_PROGRESS')
         WHERE u.account_status = 'ACTIVE'
           AND u.role = 'TECHNICIAN'
         GROUP BY
           u.user_id,
           u.full_name,
           u.email,
           u.phone_number,
           t.skill,
           t.current_location,
           t.availability
         ORDER BY t.availability DESC, active_job_count ASC, u.full_name ASC`,
      );

      return res.json({ technicians: result.rows });
    } catch (err) {
      console.error("Failed to list technicians:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// GET /api/work-orders/alerts - active escalation alerts
router.get(
  "/alerts",
  authenticate,
  authorize("COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           ea.alert_id,
           ea.request_id,
           sr.request_code,
           ea.work_order_id,
           wo.work_order_code,
           ea.reason,
           ea.severity,
           ea.is_cleared,
           ea.created_at
         FROM escalation_alerts ea
         LEFT JOIN service_requests sr ON sr.request_id = ea.request_id
         LEFT JOIN work_orders wo ON wo.work_order_id = ea.work_order_id
         WHERE ea.is_cleared = FALSE
         ORDER BY
           CASE ea.severity
             WHEN 'SAFETY_CRITICAL' THEN 1
             WHEN 'HIGH' THEN 2
             WHEN 'MEDIUM' THEN 3
             ELSE 4
           END,
           ea.created_at DESC`,
      );

      return res.json({ alerts: result.rows });
    } catch (err) {
      console.error("Failed to load escalation alerts:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// GET /api/work-orders - list work orders (optional ?status=...)
router.get(
  "/",
  authenticate,
  authorize("COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const { status } = req.query;
      const params = [];
      let whereClause = "";

      if (typeof status === "string" && status !== "ALL") {
        if (!ALLOWED_WO_STATUS.has(status)) {
          return res.status(400).json({ error: "Invalid work order status." });
        }
        params.push(status);
        whereClause = "WHERE wo.status = $1";
      }

      const result = await pool.query(
        `SELECT
           wo.work_order_id,
           wo.work_order_code,
           wo.request_id,
           sr.request_code,
           sr.issue_type,
           sr.description,
           cb.building_code,
           cb.building_name,
           r.room_number,
           a.asset_name,
           wo.coordinator_id,
           coord_u.full_name AS coordinator_name,
           wo.technician_id,
           tech_u.full_name AS technician_name,
           wo.urgency_level,
           wo.status,
           wo.due_date,
           wo.repair_notes,
           wo.created_at,
           wo.updated_at,
           wo.completed_at
         FROM work_orders wo
         JOIN service_requests sr ON sr.request_id = wo.request_id
         JOIN rooms r ON r.room_id = sr.room_id
         JOIN campus_buildings cb ON cb.building_id = r.building_id
         LEFT JOIN assets a ON a.asset_id = sr.asset_id
         JOIN users coord_u ON coord_u.user_id = wo.coordinator_id
         LEFT JOIN users tech_u ON tech_u.user_id = wo.technician_id
         ${whereClause}
         ORDER BY
           CASE wo.urgency_level
             WHEN 'SAFETY_CRITICAL' THEN 1
             WHEN 'HIGH' THEN 2
             WHEN 'MEDIUM' THEN 3
             ELSE 4
           END,
           wo.created_at DESC`,
        params,
      );

      return res.json({ work_orders: result.rows });
    } catch (err) {
      console.error("Failed to list work orders:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/work-orders - convert a SUBMITTED or REVIEWED request into a work order
router.post("/", authenticate, authorize("COORDINATOR"), async (req, res) => {
  const {
    request_id: requestId,
    technician_id: rawTechnicianId,
    urgency_level: rawUrgency,
    due_date: rawDueDate,
  } = req.body || {};

  if (typeof requestId !== "string" || !UUID_REGEX.test(requestId)) {
    return res
      .status(400)
      .json({ error: "Please provide a valid request_id." });
  }

  const technicianId = rawTechnicianId ? String(rawTechnicianId).trim() : null;
  if (technicianId && !UUID_REGEX.test(technicianId)) {
    return res.status(400).json({ error: "Please select a valid technician." });
  }

  let overrideUrgency = null;
  if (rawUrgency !== undefined && rawUrgency !== null && rawUrgency !== "") {
    if (typeof rawUrgency !== "string" || !ALLOWED_URGENCY.has(rawUrgency)) {
      return res.status(400).json({ error: "Invalid urgency level." });
    }
    overrideUrgency = rawUrgency;
  }

  let parsedDueDate = null;
  if (
    rawDueDate !== undefined &&
    rawDueDate !== null &&
    String(rawDueDate).trim() !== ""
  ) {
    const candidate = new Date(rawDueDate);
    if (Number.isNaN(candidate.getTime())) {
      return res.status(400).json({ error: "Due date must be a valid date." });
    }
    parsedDueDate = candidate.toISOString();
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const reqRes = await client.query(
      `SELECT request_id, request_code, urgency_level, status
         FROM service_requests
         WHERE request_id = $1
         FOR UPDATE`,
      [requestId],
    );

    if (reqRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Service request not found." });
    }

    const serviceRequest = reqRes.rows[0];
    if (!["SUBMITTED", "REVIEWED"].includes(serviceRequest.status)) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: `Cannot create a work order for a request with status ${serviceRequest.status}.`,
      });
    }

    const activeWoRes = await client.query(
      `SELECT work_order_code
         FROM work_orders
         WHERE request_id = $1 AND status NOT IN ('CLOSED', 'CANCELLED')
         LIMIT 1`,
      [requestId],
    );

    if (activeWoRes.rows.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: `An active work order (${activeWoRes.rows[0].work_order_code}) already exists for this request.`,
      });
    }

    if (technicianId) {
      const techRes = await client.query(
        `SELECT u.user_id
           FROM technicians t
           JOIN users u ON u.user_id = t.user_id
           WHERE u.user_id = $1
             AND u.role = 'TECHNICIAN'
             AND u.account_status = 'ACTIVE'`,
        [technicianId],
      );
      if (techRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "Selected technician does not exist or is inactive.",
        });
      }
    }

    const year = new Date().getUTCFullYear();
    const prefix = `WO-${year}-`;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [prefix]);

    const seqRes = await client.query(
      `SELECT COALESCE(MAX(CAST(SPLIT_PART(work_order_code, '-', 3) AS INT)), 0) + 1 AS next_num
         FROM work_orders
         WHERE work_order_code ~ $1`,
      [`^WO-${year}-[0-9]+$`],
    );
    const nextNum = String(seqRes.rows[0].next_num).padStart(4, "0");
    const workOrderCode = `${prefix}${nextNum}`;

    const finalUrgency = overrideUrgency || serviceRequest.urgency_level;
    const initialWoStatus = technicianId ? "ASSIGNED" : "OPEN";
    const nextReqStatus = technicianId ? "ASSIGNED" : "REVIEWED";

    const insertRes = await client.query(
      `INSERT INTO work_orders
           (work_order_code, request_id, coordinator_id, technician_id, urgency_level, status, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING
           work_order_id,
           work_order_code,
           request_id,
           coordinator_id,
           technician_id,
           urgency_level,
           status,
           due_date,
           created_at,
           updated_at`,
      [
        workOrderCode,
        requestId,
        req.user.user_id,
        technicianId,
        finalUrgency,
        initialWoStatus,
        parsedDueDate,
      ],
    );

    const created = insertRes.rows[0];

    await client.query(
      `UPDATE service_requests
         SET
           status = $1,
           reviewed_by = COALESCE(reviewed_by, $2),
           urgency_level = $3,
           updated_at = NOW()
         WHERE request_id = $4`,
      [nextReqStatus, req.user.user_id, finalUrgency, requestId],
    );

    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'WORK_ORDER_CREATED', 'WORK_ORDER', $2, $3::jsonb)`,
      [
        req.user.user_id,
        created.work_order_id,
        JSON.stringify({
          work_order_code: created.work_order_code,
          request_code: serviceRequest.request_code,
          urgency_level: created.urgency_level,
          status: created.status,
        }),
      ],
    );

    if (technicianId) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
           VALUES ($1, 'TECHNICIAN_ASSIGNED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          created.work_order_id,
          JSON.stringify({
            work_order_code: created.work_order_code,
            technician_id: technicianId,
          }),
        ],
      );
    }

    await client.query("COMMIT");
    return res.status(201).json({ work_order: created });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") {
      return res.status(409).json({
        error: "An active work order already exists for this request.",
      });
    }
    console.error("Failed to create work order:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  } finally {
    client.release();
  }
});

// PATCH /api/work-orders/:id/assign - assign or reassign technician to an OPEN or ASSIGNED work order
router.patch(
  "/:id/assign",
  authenticate,
  authorize("COORDINATOR"),
  async (req, res) => {
    const { id } = req.params;
    const { technician_id: technicianId } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid work order ID." });
    }

    if (typeof technicianId !== "string" || !UUID_REGEX.test(technicianId)) {
      return res
        .status(400)
        .json({ error: "Please select a valid technician." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, work_order_code, request_id, status
         FROM work_orders
         WHERE work_order_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Work order not found." });
      }

      const existing = existingRes.rows[0];
      if (!["OPEN", "ASSIGNED"].includes(existing.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Cannot assign a technician when work order status is ${existing.status}.`,
        });
      }

      const techRes = await client.query(
        `SELECT u.user_id, u.full_name
         FROM technicians t
         JOIN users u ON u.user_id = t.user_id
         WHERE u.user_id = $1
           AND u.role = 'TECHNICIAN'
           AND u.account_status = 'ACTIVE'`,
        [technicianId],
      );

      if (techRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "Selected technician does not exist or is inactive.",
        });
      }

      const updateRes = await client.query(
        `UPDATE work_orders
         SET
           technician_id = $1,
           status = 'ASSIGNED',
           updated_at = NOW()
         WHERE work_order_id = $2
         RETURNING
           work_order_id,
           work_order_code,
           request_id,
           technician_id,
           status,
           updated_at`,
        [technicianId, id],
      );

      await client.query(
        `UPDATE service_requests
         SET status = 'ASSIGNED', updated_at = NOW()
         WHERE request_id = $1`,
        [existing.request_id],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'TECHNICIAN_ASSIGNED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            work_order_code: existing.work_order_code,
            technician_id: technicianId,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ work_order: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to assign technician:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

module.exports = router;
