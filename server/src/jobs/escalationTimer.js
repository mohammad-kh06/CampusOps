const pool = require("../config/db");

const POLL_INTERVAL_MS = 60 * 1000; // 60 seconds
const CRITICAL_SLA_HOURS = 1;

let timerHandle = null;
let isRunning = false;

async function runEscalationSweep() {
  if (isRunning) return;
  isRunning = true;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Escalate open SAFETY_CRITICAL service requests past SLA with no active alert
    const criticalRes = await client.query(
      `SELECT
         sr.request_id,
         sr.request_code,
         sr.issue_type,
         sr.status,
         sr.submitted_at   -- <-- replace with your exact column name
       FROM service_requests sr
       WHERE sr.urgency_level = 'SAFETY_CRITICAL'
         AND sr.status NOT IN ('CLOSED', 'REJECTED', 'RESOLVED_PENDING_VERIFICATION')
         AND sr.submitted_at <= NOW() - make_interval(hours => $1)  -- <-- here too
         AND NOT EXISTS (
        SELECT 1
        FROM escalation_alerts ea
        WHERE ea.request_id = sr.request_id
      )
       FOR UPDATE OF sr SKIP LOCKED`,
      [CRITICAL_SLA_HOURS],
    );

    let escalatedCount = 0;

    for (const row of criticalRes.rows) {
      const reason = `Automated EscalationTimer: Safety-critical request ${row.request_code} (${row.issue_type}) has been open for over ${CRITICAL_SLA_HOURS} hour(s) in status ${row.status}.`;

      const alertRes = await client.query(
        `INSERT INTO escalation_alerts (request_id, reason, severity)
         VALUES ($1, $2, 'SAFETY_CRITICAL')
         RETURNING alert_id`,
        [row.request_id, reason],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES (NULL, 'ESCALATION_TRIGGERED', 'SERVICE_REQUEST', $1, $2::jsonb)`,
        [
          row.request_id,
          JSON.stringify({
            source: "EscalationTimer",
            alert_id: alertRes.rows[0].alert_id,
            request_code: row.request_code,
            status: row.status,
            sla_hours: CRITICAL_SLA_HOURS,
          }),
        ],
      );
      escalatedCount += 1;
    }

    // 2. Escalate overdue preventive maintenance schedules (avoid duplicate active alerts)
    const scheduleRes = await client.query(
      `SELECT
         ms.schedule_id,
         TO_CHAR(ms.next_checkup_date, 'YYYY-MM-DD') AS next_checkup_date,
         ms.frequency,
         a.asset_name,
         r.room_number,
         b.building_code
       FROM maintenance_schedules ms
       JOIN assets a ON a.asset_id = ms.asset_id
       JOIN rooms r ON r.room_id = a.room_id
       JOIN campus_buildings b ON b.building_id = r.building_id
       WHERE ms.is_paused = FALSE
         AND ms.next_checkup_date < CURRENT_DATE
         AND NOT EXISTS (
           SELECT 1
           FROM audit_logs al
           WHERE al.actor_id IS NULL
             AND al.action = 'SCHEDULE_OVERDUE_ALERT'
             AND al.entity_type = 'MAINTENANCE_SCHEDULE'
             AND al.record_id = ms.schedule_id
            AND al.details->>'next_checkup_date' = TO_CHAR(ms.next_checkup_date, 'YYYY-MM-DD')
         )`,
    );

    for (const row of scheduleRes.rows) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES (NULL, 'SCHEDULE_OVERDUE_ALERT', 'MAINTENANCE_SCHEDULE', $1, $2::jsonb)`,
        [
          row.schedule_id,
          JSON.stringify({
            source: "EscalationTimer",
            asset_name: row.asset_name,
            location: `${row.building_code} - Room ${row.room_number}`,
            frequency: row.frequency,
            next_checkup_date: row.next_checkup_date,
          }),
        ],
      );
      escalatedCount += 1;
    }

    await client.query("COMMIT");

    if (escalatedCount > 0) {
      console.log(
        `[EscalationTimer] Raised ${escalatedCount} automated alert(s).`,
      );
    }
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[EscalationTimer] Sweep failed:", err.message);
  } finally {
    client.release();
    isRunning = false;
  }
}

function startEscalationTimer() {
  if (timerHandle) return;
  console.log(
    `[EscalationTimer] Started (polling every ${POLL_INTERVAL_MS / 1000}s).`,
  );
  // Run once shortly after startup, then every 60 seconds
  setTimeout(runEscalationSweep, 3000);
  timerHandle = setInterval(runEscalationSweep, POLL_INTERVAL_MS);
  if (timerHandle.unref) {
    timerHandle.unref();
  }
}

function stopEscalationTimer() {
  if (!timerHandle) return;
  clearInterval(timerHandle);
  timerHandle = null;
}

module.exports = {
  startEscalationTimer,
  stopEscalationTimer,
  runEscalationSweep,
};
