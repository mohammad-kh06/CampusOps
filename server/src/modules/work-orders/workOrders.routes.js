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
const ALLOWED_WO_STATUS = new Set([
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "CANCELLED",
]);
const ALLOWED_STEP_TYPES = new Set([
  "INSPECTION",
  "PART_APPROVAL",
  "REQUESTER_CONFIRMATION",
  "SAFETY_CHECK",
  "OTHER",
]);

function validateWorkOrderId(req, res, next) {
  if (!UUID_REGEX.test(req.params.id)) {
    return res.status(400).json({ error: "Invalid work order ID." });
  }
  return next();
}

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

async function fetchPhotosForWorkOrders(woRows) {
  const issueByReq = new Map();
  const completionByWo = new Map();

  if (!woRows || woRows.length === 0) {
    return { issueByReq, completionByWo };
  }

  const requestIds = [
    ...new Set(woRows.map((row) => row.request_id).filter(Boolean)),
  ];
  const workOrderIds = [
    ...new Set(woRows.map((row) => row.work_order_id).filter(Boolean)),
  ];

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
  return { issueByReq, completionByWo };
}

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

// GET /api/work-orders/spare-parts - list spare parts inventory
router.get(
  "/spare-parts",
  authenticate,
  authorize("TECHNICIAN", "COORDINATOR", "MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           part_id,
           part_code,
           part_name,
           quantity_in_stock,
           minimum_threshold,
           updated_at
         FROM spare_parts
         ORDER BY part_name ASC`,
      );

      return res.json({ parts: result.rows });
    } catch (err) {
      console.error("Failed to load spare parts:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// GET /api/work-orders/mine - technician profile and assigned work orders with steps, parts & photos
router.get("/mine", authenticate, authorize("TECHNICIAN"), async (req, res) => {
  try {
    const [techRes, woRes] = await Promise.all([
      pool.query(
        `SELECT skill, current_location, availability
           FROM technicians
           WHERE user_id = $1`,
        [req.user.user_id],
      ),
      pool.query(
        `SELECT
             wo.work_order_id,
             wo.work_order_code,
             wo.request_id,
             sr.request_code,
             sr.issue_type,
             sr.description,
             sr.preferred_contact,
             req_u.full_name AS requester_name,
             cb.building_code,
             cb.building_name,
             r.room_number,
             a.asset_name,
             coord_u.full_name AS coordinator_name,
             wo.urgency_level,
             wo.status,
             wo.due_date,
             wo.repair_notes,
             wo.created_at,
             wo.updated_at,
             wo.completed_at
           FROM work_orders wo
           JOIN service_requests sr ON sr.request_id = wo.request_id
           JOIN users req_u ON req_u.user_id = sr.requester_id
           JOIN rooms r ON r.room_id = sr.room_id
           JOIN campus_buildings cb ON cb.building_id = r.building_id
           LEFT JOIN assets a ON a.asset_id = sr.asset_id
           JOIN users coord_u ON coord_u.user_id = wo.coordinator_id
           WHERE wo.technician_id = $1
           ORDER BY
             CASE wo.status
               WHEN 'IN_PROGRESS' THEN 1
               WHEN 'ASSIGNED' THEN 2
               WHEN 'PENDING_VERIFICATION' THEN 3
               WHEN 'OPEN' THEN 4
               WHEN 'CLOSED' THEN 5
               ELSE 6
             END,
             CASE wo.urgency_level
               WHEN 'SAFETY_CRITICAL' THEN 1
               WHEN 'HIGH' THEN 2
               WHEN 'MEDIUM' THEN 3
               ELSE 4
             END,
             wo.created_at ASC`,
        [req.user.user_id],
      ),
    ]);

    const woRows = woRes.rows;
    const stepsByWo = new Map();
    const partsByWo = new Map();
    let issueByReq = new Map();
    let completionByWo = new Map();

    if (woRows.length > 0) {
      const woIds = woRows.map((row) => row.work_order_id);
      const [stepsRes, usageRes, photoMaps] = await Promise.all([
        pool.query(
          `SELECT
               step_id,
               work_order_id,
               step_type,
               completion_status,
               notes,
               completed_at
             FROM task_steps
             WHERE work_order_id = ANY($1::uuid[])
             ORDER BY step_id ASC`,
          [woIds],
        ),
        pool.query(
          `SELECT
               pu.usage_id,
               pu.work_order_id,
               pu.part_id,
               sp.part_code,
               sp.part_name,
               pu.quantity_reserved,
               pu.quantity_used,
               pu.needs_purchase_approval,
               pu.updated_at
             FROM part_usage pu
             JOIN spare_parts sp ON sp.part_id = pu.part_id
             WHERE pu.work_order_id = ANY($1::uuid[])
             ORDER BY pu.updated_at DESC`,
          [woIds],
        ),
        fetchPhotosForWorkOrders(woRows),
      ]);

      issueByReq = photoMaps.issueByReq;
      completionByWo = photoMaps.completionByWo;

      for (const step of stepsRes.rows) {
        const list = stepsByWo.get(step.work_order_id) || [];
        list.push(step);
        stepsByWo.set(step.work_order_id, list);
      }

      for (const usage of usageRes.rows) {
        const list = partsByWo.get(usage.work_order_id) || [];
        list.push(usage);
        partsByWo.set(usage.work_order_id, list);
      }
    }

    const workOrders = woRows.map((wo) => ({
      ...wo,
      task_steps: stepsByWo.get(wo.work_order_id) || [],
      part_usage: partsByWo.get(wo.work_order_id) || [],
      issue_photos: issueByReq.get(wo.request_id) || [],
      completion_photos: completionByWo.get(wo.work_order_id) || [],
    }));

    return res.json({
      profile: techRes.rows[0] || null,
      work_orders: workOrders,
    });
  } catch (err) {
    console.error("Failed to load technician work orders:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// PATCH /api/work-orders/availability - technician toggles availability status
router.patch(
  "/availability",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { availability } = req.body || {};
    if (typeof availability !== "boolean") {
      return res.status(400).json({ error: "availability must be a boolean." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const updateRes = await client.query(
        `UPDATE technicians
         SET availability = $1
         WHERE user_id = $2
         RETURNING skill, current_location, availability`,
        [availability, req.user.user_id],
      );

      if (updateRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Technician profile not found." });
      }

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'TECHNICIAN_AVAILABILITY_UPDATED', 'TECHNICIAN', $1, $2::jsonb)`,
        [req.user.user_id, JSON.stringify({ availability })],
      );

      await client.query("COMMIT");
      return res.json({ profile: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to update availability:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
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

      const { issueByReq, completionByWo } = await fetchPhotosForWorkOrders(
        result.rows,
      );

      const workOrders = result.rows.map((wo) => ({
        ...wo,
        issue_photos: issueByReq.get(wo.request_id) || [],
        completion_photos: completionByWo.get(wo.work_order_id) || [],
      }));

      return res.json({ work_orders: workOrders });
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

// PATCH /api/work-orders/:id/start - assigned technician starts work (ASSIGNED -> IN_PROGRESS)
router.patch(
  "/:id/start",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid work order ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, work_order_code, request_id, technician_id, status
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
      if (existing.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (existing.status !== "ASSIGNED") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Only ASSIGNED work orders can be started (current status: ${existing.status}).`,
        });
      }

      const updateRes = await client.query(
        `UPDATE work_orders
         SET status = 'IN_PROGRESS', updated_at = NOW()
         WHERE work_order_id = $1
         RETURNING work_order_id, work_order_code, status, updated_at`,
        [id],
      );

      await client.query(
        `UPDATE service_requests
         SET status = 'IN_PROGRESS', updated_at = NOW()
         WHERE request_id = $1`,
        [existing.request_id],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'WORK_ORDER_STARTED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({ work_order_code: existing.work_order_code }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ work_order: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to start work order:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/work-orders/:id/notes - save repair notes on assigned/in-progress work order
router.patch(
  "/:id/notes",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { id } = req.params;
    const { repair_notes: rawNotes } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid work order ID." });
    }

    if (typeof rawNotes !== "string" || rawNotes.length > 4000) {
      return res.status(400).json({
        error: "Repair notes must be a string up to 4000 characters.",
      });
    }

    const repairNotes = rawNotes.trim();

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, work_order_code, technician_id, status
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
      if (existing.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (!["ASSIGNED", "IN_PROGRESS"].includes(existing.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Cannot edit repair notes when status is ${existing.status}.`,
        });
      }

      const updateRes = await client.query(
        `UPDATE work_orders
         SET repair_notes = $1, updated_at = NOW()
         WHERE work_order_id = $2
         RETURNING work_order_id, work_order_code, repair_notes, updated_at`,
        [repairNotes, id],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REPAIR_NOTES_UPDATED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({ work_order_code: existing.work_order_code }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ work_order: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to save repair notes:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// POST /api/work-orders/:id/steps - add a task checklist step
router.post(
  "/:id/steps",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { id } = req.params;
    const { step_type: stepType, notes: rawNotes } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid work order ID." });
    }

    if (typeof stepType !== "string" || !ALLOWED_STEP_TYPES.has(stepType)) {
      return res.status(400).json({ error: "Invalid task step type." });
    }

    const notes =
      typeof rawNotes === "string" && rawNotes.trim()
        ? rawNotes.trim().slice(0, 1000)
        : null;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, work_order_code, technician_id, status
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
      if (existing.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (!["ASSIGNED", "IN_PROGRESS"].includes(existing.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Cannot add task steps when status is ${existing.status}.`,
        });
      }

      const insertRes = await client.query(
        `INSERT INTO task_steps (work_order_id, step_type, completion_status, notes)
         VALUES ($1, $2, FALSE, $3)
         RETURNING step_id, work_order_id, step_type, completion_status, notes, completed_at`,
        [id, stepType, notes],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'TASK_STEP_ADDED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            work_order_code: existing.work_order_code,
            step_type: stepType,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.status(201).json({ step: insertRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to add task step:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/work-orders/:id/steps/:stepId - toggle task step completion
router.patch(
  "/:id/steps/:stepId",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { id, stepId } = req.params;
    const { completion_status: completionStatus, notes: rawNotes } =
      req.body || {};

    if (!UUID_REGEX.test(id) || !UUID_REGEX.test(stepId)) {
      return res.status(400).json({ error: "Invalid work order or step ID." });
    }

    if (typeof completionStatus !== "boolean") {
      return res.status(400).json({
        error: "completion_status must be a boolean.",
      });
    }

    const hasNotes = typeof rawNotes === "string";
    const normalizedNotes = hasNotes ? rawNotes.trim().slice(0, 1000) : null;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, technician_id, status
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
      if (existing.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (!["ASSIGNED", "IN_PROGRESS"].includes(existing.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Cannot update task steps when status is ${existing.status}.`,
        });
      }

      const updateRes = await client.query(
        `UPDATE task_steps
         SET
           completion_status = $1::boolean,
           completed_at = CASE WHEN $1::boolean THEN NOW() ELSE NULL END,
           notes = CASE WHEN $4::boolean THEN $5 ELSE notes END
         WHERE step_id = $2 AND work_order_id = $3
         RETURNING step_id, work_order_id, step_type, completion_status, notes, completed_at`,
        [completionStatus, stepId, id, hasNotes, normalizedNotes],
      );

      if (updateRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Task step not found." });
      }

      await client.query("COMMIT");
      return res.json({ step: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to update task step:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// POST /api/work-orders/:id/parts - log spare part usage or request purchase approval on shortfall
router.post(
  "/:id/parts",
  authenticate,
  authorize("TECHNICIAN"),
  async (req, res) => {
    const { id } = req.params;
    const { part_id: partId, quantity: rawQty } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid work order ID." });
    }

    if (typeof partId !== "string" || !UUID_REGEX.test(partId)) {
      return res
        .status(400)
        .json({ error: "Please select a valid spare part." });
    }

    const quantity = Number(rawQty);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      return res.status(400).json({
        error: "Quantity must be a whole number between 1 and 1000.",
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const woRes = await client.query(
        `SELECT work_order_id, work_order_code, technician_id, status
         FROM work_orders
         WHERE work_order_id = $1
         FOR UPDATE`,
        [id],
      );

      if (woRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Work order not found." });
      }

      const wo = woRes.rows[0];
      if (wo.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (wo.status !== "IN_PROGRESS") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "Start the work order before logging spare parts.",
        });
      }

      const partRes = await client.query(
        `SELECT part_id, part_code, part_name, quantity_in_stock, minimum_threshold
         FROM spare_parts
         WHERE part_id = $1
         FOR UPDATE`,
        [partId],
      );

      if (partRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Spare part not found." });
      }

      const part = partRes.rows[0];

      if (part.quantity_in_stock >= quantity) {
        const newStock = part.quantity_in_stock - quantity;

        await client.query(
          `UPDATE spare_parts
           SET quantity_in_stock = $1, updated_at = NOW()
           WHERE part_id = $2`,
          [newStock, partId],
        );

        const usageRes = await client.query(
          `INSERT INTO part_usage
             (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at)
           VALUES ($1, $2, 0, $3, FALSE, NOW())
           ON CONFLICT (work_order_id, part_id)
           DO UPDATE SET
             quantity_used = part_usage.quantity_used + EXCLUDED.quantity_used,
             updated_at = NOW()
           RETURNING usage_id, work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at`,
          [id, partId, quantity],
        );

        const lowStockAlert = newStock <= part.minimum_threshold;
        if (lowStockAlert) {
          const severity = newStock === 0 ? "HIGH" : "MEDIUM";
          await client.query(
            `INSERT INTO escalation_alerts (work_order_id, reason, severity)
             VALUES ($1, $2, $3)`,
            [
              id,
              `Low stock alert: ${part.part_name} (${part.part_code || "no code"}) dropped to ${newStock} (minimum: ${part.minimum_threshold}).`,
              severity,
            ],
          );
        }

        await client.query(
          `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
           VALUES ($1, 'PART_USED', 'WORK_ORDER', $2, $3::jsonb)`,
          [
            req.user.user_id,
            id,
            JSON.stringify({
              work_order_code: wo.work_order_code,
              part_code: part.part_code,
              part_name: part.part_name,
              quantity_used: quantity,
              stock_after: newStock,
            }),
          ],
        );

        await client.query("COMMIT");
        return res.status(201).json({
          usage: {
            ...usageRes.rows[0],
            part_code: part.part_code,
            part_name: part.part_name,
          },
          part_stock_after: newStock,
          flagged_for_purchase: false,
          low_stock_alert: lowStockAlert,
        });
      }

      // Insufficient stock: reserve and flag for purchase approval without going negative
      const usageRes = await client.query(
        `INSERT INTO part_usage
           (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at)
         VALUES ($1, $2, $3, 0, TRUE, NOW())
         ON CONFLICT (work_order_id, part_id)
         DO UPDATE SET
           quantity_reserved = part_usage.quantity_reserved + EXCLUDED.quantity_reserved,
           needs_purchase_approval = TRUE,
           updated_at = NOW()
         RETURNING usage_id, work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at`,
        [id, partId, quantity],
      );

      await client.query(
        `INSERT INTO escalation_alerts (work_order_id, reason, severity)
         VALUES ($1, $2, 'MEDIUM')`,
        [
          id,
          `Purchase approval needed for ${wo.work_order_code}: requested ${quantity}x ${part.part_name} (${part.quantity_in_stock} in stock).`,
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'PART_PURCHASE_APPROVAL_REQUESTED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            work_order_code: wo.work_order_code,
            part_code: part.part_code,
            part_name: part.part_name,
            quantity_requested: quantity,
            stock_available: part.quantity_in_stock,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.status(201).json({
        usage: {
          ...usageRes.rows[0],
          part_code: part.part_code,
          part_name: part.part_name,
        },
        part_stock_after: part.quantity_in_stock,
        flagged_for_purchase: true,
        low_stock_alert: true,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to log spare part:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// POST /api/work-orders/:id/complete - submit work order for verification (JSON or multipart/form-data with optional proof photos)
router.post(
  "/:id/complete",
  authenticate,
  authorize("TECHNICIAN"),
  validateWorkOrderId,
  uploadPhotos("photos", 5),
  async (req, res) => {
    const { id } = req.params;
    let client = null;
    let committed = false;

    try {
      const { repair_notes: rawNotes, captions: rawCaptions } = req.body || {};

      if (rawNotes !== undefined && typeof rawNotes !== "string") {
        return res
          .status(400)
          .json({ error: "Repair notes must be a string." });
      }

      client = await pool.connect();
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT work_order_id, work_order_code, request_id, technician_id, status, repair_notes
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
      if (existing.technician_id !== req.user.user_id) {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "This work order is not assigned to you." });
      }

      if (existing.status !== "IN_PROGRESS") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Only IN_PROGRESS work orders can be submitted for verification (current status: ${existing.status}).`,
        });
      }

      const finalNotes = (
        typeof rawNotes === "string" ? rawNotes : existing.repair_notes || ""
      ).trim();

      if (!finalNotes) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error:
            "Repair notes are required before submitting for verification.",
        });
      }

      if (finalNotes.length > 4000) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "Repair notes must be 4000 characters or fewer.",
        });
      }

      const updateRes = await client.query(
        `UPDATE work_orders
         SET
           status = 'PENDING_VERIFICATION',
           repair_notes = $1,
           completed_at = NOW(),
           updated_at = NOW()
         WHERE work_order_id = $2
         RETURNING work_order_id, work_order_code, status, repair_notes, completed_at, updated_at`,
        [finalNotes, id],
      );

      await client.query(
        `UPDATE service_requests
         SET status = 'PENDING_VERIFICATION', updated_at = NOW()
         WHERE request_id = $1`,
        [existing.request_id],
      );

      const files = Array.isArray(req.files) ? req.files : [];
      const captions = parseCaptions(rawCaptions, files.length);
      const insertedPhotos = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const photoRes = await client.query(
          `INSERT INTO photo_evidence
             (request_id, work_order_id, stage, storage_key, mime_type, file_size_bytes, caption)
           VALUES (NULL, $1, 'COMPLETION_PROOF', $2, $3, $4, $5)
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
            id,
            file.filename,
            String(file.mimetype || "").toLowerCase(),
            file.size,
            captions[i] || null,
          ],
        );
        const photo = photoRes.rows[0];
        insertedPhotos.push({ ...photo, url: `/api/photos/${photo.photo_id}` });
      }

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'WORK_ORDER_COMPLETED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            work_order_code: existing.work_order_code,
            completion_photo_count: insertedPhotos.length,
          }),
        ],
      );

      await client.query("COMMIT");
      committed = true;
      return res.json({
        work_order: {
          ...updateRes.rows[0],
          completion_photos: insertedPhotos,
        },
      });
    } catch (err) {
      if (client) {
        await client.query("ROLLBACK").catch(() => {});
      }
      console.error("Failed to complete work order:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      if (client) client.release();
      if (!committed) deleteUploadedFiles(req.files);
    }
  },
);

module.exports = router;
