const express = require("express");
const pool = require("../../config/db");
const { authenticate, authorize } = require("../../middleware/auth");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value) {
  if (typeof value !== "string" || !DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

// GET /api/manager/reports - KPI summary and operational breakdowns
router.get(
  "/reports",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const [
        reqSummaryRes,
        woSummaryRes,
        ratingRes,
        resolutionRes,
        opsCountsRes,
        byStatusRes,
        byUrgencyRes,
        byBuildingRes,
        topIssuesRes,
        techPerfRes,
      ] = await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_requests,
            COUNT(*) FILTER (WHERE status NOT IN ('CLOSED', 'REJECTED'))::int AS open_requests,
            COUNT(*) FILTER (WHERE status = 'CLOSED')::int AS closed_requests,
            COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_requests,
            COUNT(*) FILTER (
              WHERE urgency_level = 'SAFETY_CRITICAL'
                AND status NOT IN ('CLOSED', 'REJECTED')
            )::int AS open_critical_requests
          FROM service_requests
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_work_orders,
            COUNT(*) FILTER (WHERE status NOT IN ('CLOSED', 'CANCELLED'))::int AS active_work_orders
          FROM work_orders
        `),
        pool.query(`
          SELECT
            ROUND(AVG(rating)::numeric, 2)::float AS avg_rating,
            COUNT(rating)::int AS rating_count
          FROM repair_feedback
          WHERE confirmed = TRUE
        `),
        pool.query(`
          SELECT
            ROUND(
              AVG(EXTRACT(EPOCH FROM (wo.completed_at - sr.submitted_at)) / 3600.0)::numeric,
              2
            )::float AS avg_resolution_hours
          FROM work_orders wo
          JOIN service_requests sr ON sr.request_id = wo.request_id
          WHERE wo.completed_at IS NOT NULL
            AND wo.status IN ('PENDING_VERIFICATION', 'CLOSED')
            AND wo.completed_at >= sr.submitted_at
        `),
        pool.query(`
          SELECT
            (SELECT COUNT(*)::int FROM escalation_alerts WHERE is_cleared = FALSE) AS active_alerts,
            (SELECT COUNT(*)::int FROM part_usage WHERE needs_purchase_approval = TRUE) AS pending_purchase_approvals,
            (SELECT COUNT(*)::int FROM spare_parts WHERE quantity_in_stock <= minimum_threshold) AS low_stock_parts,
            (SELECT COUNT(*)::int FROM maintenance_schedules WHERE is_paused = FALSE) AS active_schedules,
            (
              SELECT COUNT(*)::int
              FROM maintenance_schedules
              WHERE is_paused = FALSE
                AND next_checkup_date < (NOW() AT TIME ZONE 'Asia/Amman')::date
            ) AS overdue_schedules
        `),
        pool.query(`
          SELECT status, COUNT(*)::int AS count
          FROM service_requests
          GROUP BY status
          ORDER BY count DESC, status ASC
        `),
        pool.query(`
          SELECT urgency_level, COUNT(*)::int AS count
          FROM service_requests
          GROUP BY urgency_level
          ORDER BY
            CASE urgency_level
              WHEN 'SAFETY_CRITICAL' THEN 1
              WHEN 'HIGH' THEN 2
              WHEN 'MEDIUM' THEN 3
              ELSE 4
            END
        `),
        pool.query(`
          SELECT
            cb.building_code,
            cb.building_name,
            COUNT(sr.request_id)::int AS count
          FROM campus_buildings cb
          LEFT JOIN rooms r ON r.building_id = cb.building_id
          LEFT JOIN service_requests sr ON sr.room_id = r.room_id
          WHERE cb.is_active = TRUE
          GROUP BY cb.building_id, cb.building_code, cb.building_name
          ORDER BY count DESC, cb.building_code ASC
        `),
        pool.query(`
          SELECT issue_type, COUNT(*)::int AS count
          FROM service_requests
          GROUP BY issue_type
          ORDER BY count DESC, issue_type ASC
          LIMIT 8
        `),
        pool.query(`
          SELECT
            u.user_id,
            u.full_name,
            t.skill,
            COUNT(wo.work_order_id) FILTER (
              WHERE wo.status IN ('ASSIGNED', 'IN_PROGRESS')
            )::int AS active_jobs,
            COUNT(wo.work_order_id) FILTER (
              WHERE wo.status = 'PENDING_VERIFICATION'
            )::int AS pending_verification,
            COUNT(wo.work_order_id) FILTER (
              WHERE wo.status = 'CLOSED'
            )::int AS closed_jobs,
            ROUND(
              AVG(rf.rating) FILTER (
                WHERE wo.status = 'CLOSED' AND rf.rating IS NOT NULL
              )::numeric,
              2
            )::float AS avg_rating
          FROM technicians t
          JOIN users u ON u.user_id = t.user_id
          LEFT JOIN work_orders wo ON wo.technician_id = t.user_id
          LEFT JOIN repair_feedback rf ON rf.request_id = wo.request_id
          WHERE u.role = 'TECHNICIAN'
          GROUP BY u.user_id, u.full_name, t.skill
          ORDER BY closed_jobs DESC, active_jobs DESC, u.full_name ASC
        `),
      ]);

      return res.json({
        summary: {
          ...reqSummaryRes.rows[0],
          ...woSummaryRes.rows[0],
          ...ratingRes.rows[0],
          ...resolutionRes.rows[0],
          ...opsCountsRes.rows[0],
        },
        requests_by_status: byStatusRes.rows,
        requests_by_urgency: byUrgencyRes.rows,
        requests_by_building: byBuildingRes.rows,
        top_issue_types: topIssuesRes.rows,
        technician_performance: techPerfRes.rows,
      });
    } catch (err) {
      console.error("Failed to generate manager reports:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// GET /api/manager/parts - spare parts inventory with reserved/used totals
router.get(
  "/parts",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          sp.part_id,
          sp.part_code,
          sp.part_name,
          sp.quantity_in_stock,
          sp.minimum_threshold,
          sp.updated_at,
          COALESCE(SUM(pu.quantity_reserved), 0)::int AS total_reserved,
          COALESCE(SUM(pu.quantity_used), 0)::int AS total_used,
          COUNT(pu.usage_id) FILTER (
            WHERE pu.needs_purchase_approval = TRUE
          )::int AS pending_approval_count
        FROM spare_parts sp
        LEFT JOIN part_usage pu ON pu.part_id = sp.part_id
        GROUP BY sp.part_id
        ORDER BY
          CASE
            WHEN sp.quantity_in_stock = 0 THEN 1
            WHEN sp.quantity_in_stock <= sp.minimum_threshold THEN 2
            ELSE 3
          END,
          sp.part_name ASC
      `);

      return res.json({ parts: result.rows });
    } catch (err) {
      console.error("Failed to list spare parts:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/manager/parts - create a new spare part
router.post("/parts", authenticate, authorize("MANAGER"), async (req, res) => {
  const {
    part_code: rawCode,
    part_name: rawName,
    quantity_in_stock: rawQty = 0,
    minimum_threshold: rawMin = 5,
  } = req.body || {};

  if (
    typeof rawName !== "string" ||
    !rawName.trim() ||
    rawName.trim().length > 150
  ) {
    return res.status(400).json({
      error: "Part name is required (max 150 characters).",
    });
  }

  let partCode = null;
  if (
    rawCode !== undefined &&
    rawCode !== null &&
    String(rawCode).trim() !== ""
  ) {
    const trimmedCode = String(rawCode).trim();
    if (trimmedCode.length > 40) {
      return res.status(400).json({
        error: "Part code must be 40 characters or fewer.",
      });
    }
    partCode = trimmedCode;
  }

  const quantityInStock = Number(rawQty);
  if (
    !Number.isInteger(quantityInStock) ||
    quantityInStock < 0 ||
    quantityInStock > 1000000
  ) {
    return res.status(400).json({
      error: "Initial stock must be a whole number of 0 or more.",
    });
  }

  const minimumThreshold = Number(rawMin);
  if (
    !Number.isInteger(minimumThreshold) ||
    minimumThreshold < 0 ||
    minimumThreshold > 100000
  ) {
    return res.status(400).json({
      error: "Minimum threshold must be a whole number of 0 or more.",
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const insertRes = await client.query(
      `INSERT INTO spare_parts
           (part_code, part_name, quantity_in_stock, minimum_threshold, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         RETURNING part_id, part_code, part_name, quantity_in_stock, minimum_threshold, updated_at`,
      [partCode, rawName.trim(), quantityInStock, minimumThreshold],
    );

    const created = insertRes.rows[0];

    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'SPARE_PART_CREATED', 'SPARE_PART', $2, $3::jsonb)`,
      [
        req.user.user_id,
        created.part_id,
        JSON.stringify({
          part_code: created.part_code,
          part_name: created.part_name,
          quantity_in_stock: created.quantity_in_stock,
          minimum_threshold: created.minimum_threshold,
        }),
      ],
    );

    await client.query("COMMIT");
    return res.status(201).json({ part: created });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") {
      return res.status(409).json({
        error: "A spare part with that part code already exists.",
      });
    }
    console.error("Failed to create spare part:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  } finally {
    client.release();
  }
});

// PATCH /api/manager/parts/:id - restock or update spare part details
router.patch(
  "/parts/:id",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { id } = req.params;
    const {
      part_code: rawCode,
      part_name: rawName,
      restock_amount: rawRestock,
      quantity_in_stock: rawQty,
      minimum_threshold: rawMin,
    } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid part ID." });
    }

    if (rawRestock !== undefined && rawQty !== undefined) {
      return res.status(400).json({
        error: "Provide either restock_amount or quantity_in_stock, not both.",
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT part_id, part_code, part_name, quantity_in_stock, minimum_threshold
         FROM spare_parts
         WHERE part_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Spare part not found." });
      }

      const existing = existingRes.rows[0];
      let nextName = existing.part_name;
      let nextCode = existing.part_code;
      let nextStock = existing.quantity_in_stock;
      let nextMin = existing.minimum_threshold;

      if (rawName !== undefined) {
        if (
          typeof rawName !== "string" ||
          !rawName.trim() ||
          rawName.trim().length > 150
        ) {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "Part name must be 1 to 150 characters." });
        }
        nextName = rawName.trim();
      }

      if (rawCode !== undefined) {
        if (rawCode === null || String(rawCode).trim() === "") {
          nextCode = null;
        } else {
          const trimmedCode = String(rawCode).trim();
          if (trimmedCode.length > 40) {
            await client.query("ROLLBACK");
            return res
              .status(400)
              .json({ error: "Part code must be 40 characters or fewer." });
          }
          nextCode = trimmedCode;
        }
      }

      if (rawRestock !== undefined) {
        const amount = Number(rawRestock);
        if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error:
              "Restock amount must be a whole number between 1 and 100000.",
          });
        }
        nextStock = existing.quantity_in_stock + amount;
      } else if (rawQty !== undefined) {
        const qty = Number(rawQty);
        if (!Number.isInteger(qty) || qty < 0 || qty > 1000000) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Stock quantity must be a whole number of 0 or more.",
          });
        }
        nextStock = qty;
      }

      if (rawMin !== undefined) {
        const min = Number(rawMin);
        if (!Number.isInteger(min) || min < 0 || min > 100000) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Minimum threshold must be a whole number of 0 or more.",
          });
        }
        nextMin = min;
      }

      const updateRes = await client.query(
        `UPDATE spare_parts
         SET
           part_code = $1,
           part_name = $2,
           quantity_in_stock = $3,
           minimum_threshold = $4,
           updated_at = NOW()
         WHERE part_id = $5
         RETURNING part_id, part_code, part_name, quantity_in_stock, minimum_threshold, updated_at`,
        [nextCode, nextName, nextStock, nextMin, id],
      );

      const updated = updateRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'SPARE_PART_UPDATED', 'SPARE_PART', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            part_code: updated.part_code,
            part_name: updated.part_name,
            stock_before: existing.quantity_in_stock,
            stock_after: updated.quantity_in_stock,
            minimum_threshold: updated.minimum_threshold,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ part: updated });
    } catch (err) {
      await client.query("ROLLBACK");
      if (err.code === "23505") {
        return res.status(409).json({
          error: "Another spare part already uses that part code.",
        });
      }
      console.error("Failed to update spare part:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// GET /api/manager/purchase-approvals - list part requests awaiting purchase approval
router.get(
  "/purchase-approvals",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          pu.usage_id,
          pu.work_order_id,
          wo.work_order_code,
          wo.status AS work_order_status,
          sr.request_code,
          sr.issue_type,
          tech_u.full_name AS technician_name,
          pu.part_id,
          sp.part_code,
          sp.part_name,
          sp.quantity_in_stock,
          sp.minimum_threshold,
          pu.quantity_reserved,
          pu.quantity_used,
          pu.updated_at
        FROM part_usage pu
        JOIN spare_parts sp ON sp.part_id = pu.part_id
        JOIN work_orders wo ON wo.work_order_id = pu.work_order_id
        JOIN service_requests sr ON sr.request_id = wo.request_id
        LEFT JOIN users tech_u ON tech_u.user_id = wo.technician_id
        WHERE pu.needs_purchase_approval = TRUE
        ORDER BY pu.updated_at DESC
      `);

      return res.json({ approvals: result.rows });
    } catch (err) {
      console.error("Failed to load purchase approvals:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// PATCH /api/manager/purchase-approvals/:usageId/approve - approve and fulfill reserved quantity
router.patch(
  "/purchase-approvals/:usageId/approve",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { usageId } = req.params;
    const { approve_shortfall_purchase: approveShortfall = false } =
      req.body || {};

    if (!UUID_REGEX.test(usageId)) {
      return res.status(400).json({ error: "Invalid usage ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const usageRes = await client.query(
        `SELECT
           pu.usage_id,
           pu.work_order_id,
           pu.part_id,
           pu.quantity_reserved,
           pu.quantity_used,
           pu.needs_purchase_approval,
           wo.work_order_code
         FROM part_usage pu
         JOIN work_orders wo ON wo.work_order_id = pu.work_order_id
         WHERE pu.usage_id = $1
         FOR UPDATE OF pu`,
        [usageId],
      );

      if (usageRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res
          .status(404)
          .json({ error: "Purchase approval entry not found." });
      }

      const usage = usageRes.rows[0];
      if (!usage.needs_purchase_approval || usage.quantity_reserved < 1) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "This entry does not have a pending purchase approval.",
        });
      }

      const partRes = await client.query(
        `SELECT part_id, part_code, part_name, quantity_in_stock
         FROM spare_parts
         WHERE part_id = $1
         FOR UPDATE`,
        [usage.part_id],
      );

      const part = partRes.rows[0];
      const shortfall = Math.max(
        0,
        usage.quantity_reserved - part.quantity_in_stock,
      );

      if (shortfall > 0 && approveShortfall !== true) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Stock is short by ${shortfall} unit(s). Confirm shortfall procurement to fulfill this approval.`,
        });
      }

      const stockAfter =
        part.quantity_in_stock + shortfall - usage.quantity_reserved;

      await client.query(
        `UPDATE spare_parts
         SET quantity_in_stock = $1, updated_at = NOW()
         WHERE part_id = $2`,
        [stockAfter, part.part_id],
      );

      const updateUsageRes = await client.query(
        `UPDATE part_usage
         SET
           quantity_used = quantity_used + quantity_reserved,
           quantity_reserved = 0,
           needs_purchase_approval = FALSE,
           updated_at = NOW()
         WHERE usage_id = $1
         RETURNING usage_id, work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at`,
        [usageId],
      );

      await client.query(
        `UPDATE escalation_alerts
         SET is_cleared = TRUE, cleared_at = NOW()
         WHERE work_order_id = $1
           AND is_cleared = FALSE
           AND reason LIKE 'Purchase approval needed%'
           AND POSITION($2 IN reason) > 0`,
        [usage.work_order_id, part.part_name],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'PURCHASE_APPROVAL_APPROVED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          usage.work_order_id,
          JSON.stringify({
            work_order_code: usage.work_order_code,
            part_code: part.part_code,
            part_name: part.part_name,
            quantity_fulfilled: usage.quantity_reserved,
            shortfall_procured: shortfall,
            stock_before: part.quantity_in_stock,
            stock_after: stockAfter,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({
        usage: updateUsageRes.rows[0],
        shortfall_procured: shortfall,
        stock_after: stockAfter,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to approve purchase request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/manager/purchase-approvals/:usageId/reject - reject pending part purchase request
router.patch(
  "/purchase-approvals/:usageId/reject",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { usageId } = req.params;
    const { reason: rawReason } = req.body || {};

    if (!UUID_REGEX.test(usageId)) {
      return res.status(400).json({ error: "Invalid usage ID." });
    }

    if (
      typeof rawReason !== "string" ||
      !rawReason.trim() ||
      rawReason.trim().length > 500
    ) {
      return res.status(400).json({
        error: "A rejection reason is required (max 500 characters).",
      });
    }

    const reason = rawReason.trim();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const usageRes = await client.query(
        `SELECT
           pu.usage_id,
           pu.work_order_id,
           pu.part_id,
           pu.quantity_reserved,
           pu.needs_purchase_approval,
           wo.work_order_code,
           sp.part_code,
           sp.part_name
         FROM part_usage pu
         JOIN work_orders wo ON wo.work_order_id = pu.work_order_id
         JOIN spare_parts sp ON sp.part_id = pu.part_id
         WHERE pu.usage_id = $1
         FOR UPDATE OF pu`,
        [usageId],
      );

      if (usageRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res
          .status(404)
          .json({ error: "Purchase approval entry not found." });
      }

      const usage = usageRes.rows[0];
      if (!usage.needs_purchase_approval) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "This entry does not have a pending purchase approval.",
        });
      }

      const updateUsageRes = await client.query(
        `UPDATE part_usage
         SET
           quantity_reserved = 0,
           needs_purchase_approval = FALSE,
           updated_at = NOW()
         WHERE usage_id = $1
         RETURNING usage_id, work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval, updated_at`,
        [usageId],
      );

      await client.query(
        `UPDATE escalation_alerts
         SET is_cleared = TRUE, cleared_at = NOW()
         WHERE work_order_id = $1
           AND is_cleared = FALSE
           AND reason LIKE 'Purchase approval needed%'
           AND POSITION($2 IN reason) > 0`,
        [usage.work_order_id, usage.part_name],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'PURCHASE_APPROVAL_REJECTED', 'WORK_ORDER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          usage.work_order_id,
          JSON.stringify({
            work_order_code: usage.work_order_code,
            part_code: usage.part_code,
            part_name: usage.part_name,
            quantity_rejected: usage.quantity_reserved,
            reason,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ usage: updateUsageRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to reject purchase request:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// GET /api/manager/alerts - list active (or all) escalation alerts
router.get(
  "/alerts",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const includeCleared = req.query.include_cleared === "true";
      const whereClause = includeCleared ? "" : "WHERE ea.is_cleared = FALSE";

      const result = await pool.query(`
        SELECT
          ea.alert_id,
          ea.request_id,
          sr.request_code,
          ea.work_order_id,
          wo.work_order_code,
          ea.reason,
          ea.severity,
          ea.is_cleared,
          ea.created_at,
          ea.cleared_at
        FROM escalation_alerts ea
        LEFT JOIN service_requests sr ON sr.request_id = ea.request_id
        LEFT JOIN work_orders wo ON wo.work_order_id = ea.work_order_id
        ${whereClause}
        ORDER BY
          ea.is_cleared ASC,
          CASE ea.severity
            WHEN 'SAFETY_CRITICAL' THEN 1
            WHEN 'HIGH' THEN 2
            WHEN 'MEDIUM' THEN 3
            ELSE 4
          END,
          ea.created_at DESC
      `);

      return res.json({ alerts: result.rows });
    } catch (err) {
      console.error("Failed to load alerts:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// PATCH /api/manager/alerts/:id/clear - acknowledge and clear an active alert
router.patch(
  "/alerts/:id/clear",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid alert ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT alert_id, reason, severity, is_cleared
         FROM escalation_alerts
         WHERE alert_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Alert not found." });
      }

      const existing = existingRes.rows[0];
      if (existing.is_cleared) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Alert is already cleared." });
      }

      const updateRes = await client.query(
        `UPDATE escalation_alerts
         SET is_cleared = TRUE, cleared_at = NOW()
         WHERE alert_id = $1
         RETURNING alert_id, is_cleared, cleared_at`,
        [id],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'ALERT_CLEARED', 'ESCALATION_ALERT', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            severity: existing.severity,
            reason: existing.reason,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ alert: updateRes.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to clear alert:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// GET /api/manager/assets - list campus assets with room/building and schedule counts
router.get(
  "/assets",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          a.asset_id,
          a.room_id,
          r.room_number,
          cb.building_code,
          cb.building_name,
          a.asset_name,
          a.category,
          a.condition,
          TO_CHAR(a.warranty_expiry, 'YYYY-MM-DD') AS warranty_expiry,
          a.is_active,
          COUNT(ms.schedule_id) FILTER (WHERE ms.is_paused = FALSE)::int AS active_schedule_count
        FROM assets a
        JOIN rooms r ON r.room_id = a.room_id
        JOIN campus_buildings cb ON cb.building_id = r.building_id
        LEFT JOIN maintenance_schedules ms ON ms.asset_id = a.asset_id
        GROUP BY a.asset_id, r.room_number, cb.building_code, cb.building_name
        ORDER BY a.is_active DESC, cb.building_code ASC, r.room_number ASC, a.asset_name ASC
      `);

      return res.json({ assets: result.rows });
    } catch (err) {
      console.error("Failed to list assets:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/manager/assets - register a new campus asset
router.post("/assets", authenticate, authorize("MANAGER"), async (req, res) => {
  const {
    room_id: roomId,
    asset_name: rawName,
    category: rawCategory,
    condition: rawCondition = "GOOD",
    warranty_expiry: rawWarranty = null,
  } = req.body || {};

  if (typeof roomId !== "string" || !UUID_REGEX.test(roomId)) {
    return res.status(400).json({ error: "Please select a valid room." });
  }

  if (
    typeof rawName !== "string" ||
    !rawName.trim() ||
    rawName.trim().length > 150
  ) {
    return res
      .status(400)
      .json({ error: "Asset name is required (max 150 characters)." });
  }

  if (
    typeof rawCategory !== "string" ||
    !rawCategory.trim() ||
    rawCategory.trim().length > 80
  ) {
    return res
      .status(400)
      .json({ error: "Category is required (max 80 characters)." });
  }

  if (
    typeof rawCondition !== "string" ||
    !rawCondition.trim() ||
    rawCondition.trim().length > 40
  ) {
    return res
      .status(400)
      .json({ error: "Condition must be 1 to 40 characters." });
  }

  let warrantyExpiry = null;
  if (
    rawWarranty !== null &&
    rawWarranty !== undefined &&
    String(rawWarranty).trim() !== ""
  ) {
    const dateStr = String(rawWarranty).trim();
    if (!isValidIsoDate(dateStr)) {
      return res.status(400).json({
        error: "Warranty expiry must be a valid YYYY-MM-DD date.",
      });
    }
    warrantyExpiry = dateStr;
  }

  const client = await pool.connect();
  try {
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

    const insertRes = await client.query(
      `INSERT INTO assets (room_id, asset_name, category, condition, warranty_expiry, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING
           asset_id,
           room_id,
           asset_name,
           category,
           condition,
           TO_CHAR(warranty_expiry, 'YYYY-MM-DD') AS warranty_expiry,
           is_active`,
      [
        roomId,
        rawName.trim(),
        rawCategory.trim(),
        rawCondition.trim(),
        warrantyExpiry,
      ],
    );

    const created = insertRes.rows[0];

    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'ASSET_CREATED', 'ASSET', $2, $3::jsonb)`,
      [
        req.user.user_id,
        created.asset_id,
        JSON.stringify({
          asset_name: created.asset_name,
          category: created.category,
          condition: created.condition,
        }),
      ],
    );

    await client.query("COMMIT");
    return res.status(201).json({ asset: created });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Failed to create asset:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  } finally {
    client.release();
  }
});

// PATCH /api/manager/assets/:id - update asset condition, warranty, details, or active status
router.patch(
  "/assets/:id",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { id } = req.params;
    const {
      asset_name: rawName,
      category: rawCategory,
      condition: rawCondition,
      warranty_expiry: rawWarranty,
      is_active: rawActive,
    } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid asset ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT
           asset_id,
           asset_name,
           category,
           condition,
           TO_CHAR(warranty_expiry, 'YYYY-MM-DD') AS warranty_expiry,
           is_active
         FROM assets
         WHERE asset_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Asset not found." });
      }

      const existing = existingRes.rows[0];
      let nextName = existing.asset_name;
      let nextCategory = existing.category;
      let nextCondition = existing.condition;
      let nextWarranty = existing.warranty_expiry;
      let nextActive = existing.is_active;

      if (rawName !== undefined) {
        if (
          typeof rawName !== "string" ||
          !rawName.trim() ||
          rawName.trim().length > 150
        ) {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "Asset name must be 1 to 150 characters." });
        }
        nextName = rawName.trim();
      }

      if (rawCategory !== undefined) {
        if (
          typeof rawCategory !== "string" ||
          !rawCategory.trim() ||
          rawCategory.trim().length > 80
        ) {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "Category must be 1 to 80 characters." });
        }
        nextCategory = rawCategory.trim();
      }

      if (rawCondition !== undefined) {
        if (
          typeof rawCondition !== "string" ||
          !rawCondition.trim() ||
          rawCondition.trim().length > 40
        ) {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "Condition must be 1 to 40 characters." });
        }
        nextCondition = rawCondition.trim();
      }

      if (rawWarranty !== undefined) {
        if (rawWarranty === null || String(rawWarranty).trim() === "") {
          nextWarranty = null;
        } else {
          const dateStr = String(rawWarranty).trim();
          if (!isValidIsoDate(dateStr)) {
            await client.query("ROLLBACK");
            return res.status(400).json({
              error: "Warranty expiry must be a valid YYYY-MM-DD date.",
            });
          }
          nextWarranty = dateStr;
        }
      }

      if (rawActive !== undefined) {
        if (typeof rawActive !== "boolean") {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "is_active must be a boolean." });
        }
        nextActive = rawActive;
      }

      const updateRes = await client.query(
        `UPDATE assets
         SET
           asset_name = $1,
           category = $2,
           condition = $3,
           warranty_expiry = $4,
           is_active = $5
         WHERE asset_id = $6
         RETURNING
           asset_id,
           room_id,
           asset_name,
           category,
           condition,
           TO_CHAR(warranty_expiry, 'YYYY-MM-DD') AS warranty_expiry,
           is_active`,
        [nextName, nextCategory, nextCondition, nextWarranty, nextActive, id],
      );

      const updated = updateRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'ASSET_UPDATED', 'ASSET', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            asset_name: updated.asset_name,
            previous_condition: existing.condition,
            condition: updated.condition,
            is_active: updated.is_active,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ asset: updated });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to update asset:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// GET /api/manager/schedules - preventive maintenance schedules
router.get(
  "/schedules",
  authenticate,
  authorize("MANAGER", "ADMIN"),
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          ms.schedule_id,
          ms.asset_id,
          a.asset_name,
          a.category,
          a.condition,
          r.room_number,
          cb.building_code,
          cb.building_name,
          ms.created_by,
          u.full_name AS created_by_name,
          ms.frequency,
          TO_CHAR(ms.next_checkup_date, 'YYYY-MM-DD') AS next_checkup_date,
          ms.notes,
          ms.is_paused,
          ms.created_at,
          (
            NOT ms.is_paused
            AND ms.next_checkup_date < (NOW() AT TIME ZONE 'Asia/Amman')::date
          ) AS is_overdue
        FROM maintenance_schedules ms
        JOIN assets a ON a.asset_id = ms.asset_id
        JOIN rooms r ON r.room_id = a.room_id
        JOIN campus_buildings cb ON cb.building_id = r.building_id
        JOIN users u ON u.user_id = ms.created_by
        ORDER BY
          ms.is_paused ASC,
          ms.next_checkup_date ASC,
          a.asset_name ASC
      `);

      return res.json({ schedules: result.rows });
    } catch (err) {
      console.error("Failed to list maintenance schedules:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

// POST /api/manager/schedules - create a preventive maintenance schedule
router.post(
  "/schedules",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const {
      asset_id: assetId,
      frequency: rawFrequency,
      next_checkup_date: rawDate,
      notes: rawNotes,
    } = req.body || {};

    if (typeof assetId !== "string" || !UUID_REGEX.test(assetId)) {
      return res.status(400).json({ error: "Please select a valid asset." });
    }

    if (
      typeof rawFrequency !== "string" ||
      !rawFrequency.trim() ||
      rawFrequency.trim().length > 40
    ) {
      return res.status(400).json({
        error: "Frequency is required (max 40 characters).",
      });
    }

    if (!isValidIsoDate(rawDate)) {
      return res.status(400).json({
        error: "Next checkup date must be a valid YYYY-MM-DD date.",
      });
    }

    let notes = null;
    if (
      rawNotes !== undefined &&
      rawNotes !== null &&
      String(rawNotes).trim() !== ""
    ) {
      const trimmed = String(rawNotes).trim();
      if (trimmed.length > 1000) {
        return res
          .status(400)
          .json({ error: "Notes must be 1000 characters or fewer." });
      }
      notes = trimmed;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const assetCheck = await client.query(
        "SELECT asset_id, asset_name FROM assets WHERE asset_id = $1 AND is_active = TRUE",
        [assetId],
      );
      if (assetCheck.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "Selected asset does not exist or is inactive.",
        });
      }

      const insertRes = await client.query(
        `INSERT INTO maintenance_schedules
           (asset_id, created_by, frequency, next_checkup_date, notes, is_paused)
         VALUES ($1, $2, $3, $4, $5, FALSE)
         RETURNING
           schedule_id,
           asset_id,
           created_by,
           frequency,
           TO_CHAR(next_checkup_date, 'YYYY-MM-DD') AS next_checkup_date,
           notes,
           is_paused,
           created_at`,
        [assetId, req.user.user_id, rawFrequency.trim(), rawDate, notes],
      );

      const created = insertRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'SCHEDULE_CREATED', 'MAINTENANCE_SCHEDULE', $2, $3::jsonb)`,
        [
          req.user.user_id,
          created.schedule_id,
          JSON.stringify({
            asset_name: assetCheck.rows[0].asset_name,
            frequency: created.frequency,
            next_checkup_date: created.next_checkup_date,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.status(201).json({ schedule: created });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to create maintenance schedule:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/manager/schedules/:id - update frequency, checkup date, notes, or pause/resume
router.patch(
  "/schedules/:id",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { id } = req.params;
    const {
      frequency: rawFrequency,
      next_checkup_date: rawDate,
      notes: rawNotes,
      is_paused: rawPaused,
    } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid schedule ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT
           schedule_id,
           asset_id,
           frequency,
           TO_CHAR(next_checkup_date, 'YYYY-MM-DD') AS next_checkup_date,
           notes,
           is_paused
         FROM maintenance_schedules
         WHERE schedule_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res
          .status(404)
          .json({ error: "Maintenance schedule not found." });
      }

      const existing = existingRes.rows[0];
      let nextFrequency = existing.frequency;
      let nextDate = existing.next_checkup_date;
      let nextNotes = existing.notes;
      let nextPaused = existing.is_paused;

      if (rawFrequency !== undefined) {
        if (
          typeof rawFrequency !== "string" ||
          !rawFrequency.trim() ||
          rawFrequency.trim().length > 40
        ) {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "Frequency must be 1 to 40 characters." });
        }
        nextFrequency = rawFrequency.trim();
      }

      if (rawDate !== undefined) {
        if (!isValidIsoDate(rawDate)) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Next checkup date must be a valid YYYY-MM-DD date.",
          });
        }
        nextDate = rawDate;
      }

      if (rawNotes !== undefined) {
        if (rawNotes === null || String(rawNotes).trim() === "") {
          nextNotes = null;
        } else {
          const trimmed = String(rawNotes).trim();
          if (trimmed.length > 1000) {
            await client.query("ROLLBACK");
            return res
              .status(400)
              .json({ error: "Notes must be 1000 characters or fewer." });
          }
          nextNotes = trimmed;
        }
      }

      if (rawPaused !== undefined) {
        if (typeof rawPaused !== "boolean") {
          await client.query("ROLLBACK");
          return res
            .status(400)
            .json({ error: "is_paused must be a boolean." });
        }
        nextPaused = rawPaused;
      }

      const updateRes = await client.query(
        `UPDATE maintenance_schedules
         SET
           frequency = $1,
           next_checkup_date = $2,
           notes = $3,
           is_paused = $4
         WHERE schedule_id = $5
         RETURNING
           schedule_id,
           asset_id,
           created_by,
           frequency,
           TO_CHAR(next_checkup_date, 'YYYY-MM-DD') AS next_checkup_date,
           notes,
           is_paused,
           created_at`,
        [nextFrequency, nextDate, nextNotes, nextPaused, id],
      );

      const updated = updateRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'SCHEDULE_UPDATED', 'MAINTENANCE_SCHEDULE', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            frequency: updated.frequency,
            next_checkup_date: updated.next_checkup_date,
            is_paused: updated.is_paused,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ schedule: updated });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to update maintenance schedule:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// DELETE /api/manager/schedules/:id - delete a preventive maintenance schedule
router.delete(
  "/schedules/:id",
  authenticate,
  authorize("MANAGER"),
  async (req, res) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid schedule ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const delRes = await client.query(
        `DELETE FROM maintenance_schedules
         WHERE schedule_id = $1
         RETURNING schedule_id, asset_id, frequency`,
        [id],
      );

      if (delRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res
          .status(404)
          .json({ error: "Maintenance schedule not found." });
      }

      const deleted = delRes.rows[0];

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'SCHEDULE_DELETED', 'MAINTENANCE_SCHEDULE', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            asset_id: deleted.asset_id,
            frequency: deleted.frequency,
          }),
        ],
      );

      await client.query("COMMIT");
      return res.json({ deleted_id: id });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to delete maintenance schedule:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

module.exports = router;
