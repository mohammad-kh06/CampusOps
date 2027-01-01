const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const bcrypt = require("bcryptjs");
const pool = require("./db");

const DEV_PASSWORD = "CampusOps123!";

async function upsertUser(
  client,
  { fullName, email, phone, role, passwordHash, accountStatus = "ACTIVE" },
) {
  const existing = await client.query(
    "SELECT user_id FROM users WHERE LOWER(email) = LOWER($1)",
    [email],
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].user_id;
  }
  const inserted = await client.query(
    `INSERT INTO users (full_name, email, phone_number, password_hash, role, account_status)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING user_id`,
    [fullName, email, phone, passwordHash, role, accountStatus],
  );
  return inserted.rows[0].user_id;
}

async function upsertBuilding(client, code, name) {
  await client.query(
    `INSERT INTO campus_buildings (building_code, building_name)
     VALUES ($1, $2)
     ON CONFLICT (building_code) DO NOTHING`,
    [code, name],
  );
  const res = await client.query(
    "SELECT building_id FROM campus_buildings WHERE building_code = $1",
    [code],
  );
  return res.rows[0].building_id;
}

async function upsertRoom(client, buildingId, roomNumber, floor, roomType) {
  await client.query(
    `INSERT INTO rooms (building_id, room_number, floor, room_type)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (building_id, room_number) DO NOTHING`,
    [buildingId, roomNumber, floor, roomType],
  );
  const res = await client.query(
    "SELECT room_id FROM rooms WHERE building_id = $1 AND room_number = $2",
    [buildingId, roomNumber],
  );
  return res.rows[0].room_id;
}

async function ensureAsset(
  client,
  roomId,
  assetName,
  category,
  condition,
  warrantyExpiry,
) {
  const existing = await client.query(
    "SELECT asset_id FROM assets WHERE room_id = $1 AND asset_name = $2",
    [roomId, assetName],
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].asset_id;
  }
  const inserted = await client.query(
    `INSERT INTO assets (room_id, asset_name, category, condition, warranty_expiry)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING asset_id`,
    [roomId, assetName, category, condition, warrantyExpiry],
  );
  return inserted.rows[0].asset_id;
}

async function upsertPart(client, code, name, stock, minThreshold) {
  await client.query(
    `INSERT INTO spare_parts (part_code, part_name, quantity_in_stock, minimum_threshold)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (part_code) DO NOTHING`,
    [code, name, stock, minThreshold],
  );
  const res = await client.query(
    "SELECT part_id FROM spare_parts WHERE part_code = $1",
    [code],
  );
  return res.rows[0].part_id;
}

async function ensureSchedule(
  client,
  { assetId, managerId, frequency, offsetDays, notes, isPaused = false },
) {
  const existing = await client.query(
    "SELECT schedule_id FROM maintenance_schedules WHERE asset_id = $1 LIMIT 1",
    [assetId],
  );
  if (existing.rows.length > 0) {
    return;
  }
  await client.query(
    `INSERT INTO maintenance_schedules (asset_id, created_by, frequency, next_checkup_date, notes, is_paused)
     VALUES ($1, $2, $3, CURRENT_DATE + make_interval(days => $4::int), $5, $6)`,
    [assetId, managerId, frequency, offsetDays, notes, isPaused],
  );
}

async function insertRequest(
  client,
  {
    code,
    requesterId,
    reviewedBy = null,
    roomId,
    assetId = null,
    issueType,
    description,
    preferredContact,
    urgency,
    status,
    rejectionReason = null,
    submittedHoursAgo,
    updatedHoursAgo,
  },
) {
  const res = await client.query(
    `INSERT INTO service_requests (
       request_code, requester_id, reviewed_by, room_id, asset_id,
       issue_type, description, preferred_contact, urgency_level, status,
       rejection_reason, submitted_at, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, $9, $10,
       $11,
       NOW() - make_interval(hours => $12::int),
       NOW() - make_interval(hours => $13::int)
     )
     ON CONFLICT (request_code) DO NOTHING
     RETURNING request_id`,
    [
      code,
      requesterId,
      reviewedBy,
      roomId,
      assetId,
      issueType,
      description,
      preferredContact,
      urgency,
      status,
      rejectionReason,
      submittedHoursAgo,
      updatedHoursAgo,
    ],
  );
  return res.rows.length > 0 ? res.rows[0].request_id : null;
}

async function insertWorkOrder(
  client,
  {
    code,
    requestId,
    coordinatorId,
    technicianId = null,
    urgency,
    status,
    dueHoursFromNow = null,
    repairNotes = null,
    createdHoursAgo,
    updatedHoursAgo,
    completedHoursAgo = null,
  },
) {
  const res = await client.query(
    `INSERT INTO work_orders (
       work_order_code, request_id, coordinator_id, technician_id,
       urgency_level, status, due_date, repair_notes,
       created_at, updated_at, completed_at
     )
     VALUES (
       $1, $2, $3, $4,
       $5, $6,
       CASE WHEN $7::int IS NULL THEN NULL ELSE NOW() + make_interval(hours => $7::int) END,
       $8,
       NOW() - make_interval(hours => $9::int),
       NOW() - make_interval(hours => $10::int),
       CASE WHEN $11::int IS NULL THEN NULL ELSE NOW() - make_interval(hours => $11::int) END
     )
     ON CONFLICT (work_order_code) DO NOTHING
     RETURNING work_order_id`,
    [
      code,
      requestId,
      coordinatorId,
      technicianId,
      urgency,
      status,
      dueHoursFromNow,
      repairNotes,
      createdHoursAgo,
      updatedHoursAgo,
      completedHoursAgo,
    ],
  );
  return res.rows.length > 0 ? res.rows[0].work_order_id : null;
}

async function insertTaskStep(
  client,
  { workOrderId, stepType, completed, notes, completedHoursAgo = 0 },
) {
  await client.query(
    `INSERT INTO task_steps (work_order_id, step_type, completion_status, notes, completed_at)
     VALUES ($1, $2, $3, $4, CASE WHEN $3 THEN NOW() - make_interval(hours => $5::int) ELSE NULL END)`,
    [workOrderId, stepType, completed, notes, completedHoursAgo],
  );
}

async function insertAuditLog(
  client,
  { actorId, action, entityType, recordId, details, hoursAgo },
) {
  await client.query(
    `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details, created_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, NOW() - make_interval(hours => $6::int))`,
    [actorId, action, entityType, recordId, JSON.stringify(details), hoursAgo],
  );
}

async function runSeed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(DEV_PASSWORD, 10);

    // =================================================================
    // 1. USERS (5 core demo accounts + 5 additional accounts, @ju.edu.jo)
    // =================================================================
    const requesterId = await upsertUser(client, {
      fullName: "Tariq Mansour",
      email: "t.mansour@ju.edu.jo",
      phone: "0790000001",
      role: "REQUESTER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO requesters (user_id, department_or_faculty)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE
         SET department_or_faculty = EXCLUDED.department_or_faculty`,
      [requesterId, "King Abdullah II School of IT (KASIT)"],
    );

    const nadiaId = await upsertUser(client, {
      fullName: "Dr. Nadia Al-Momani",
      email: "n.momani@ju.edu.jo",
      phone: "0790000006",
      role: "REQUESTER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO requesters (user_id, department_or_faculty)
       VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [nadiaId, "School of Engineering"],
    );

    const yousefId = await upsertUser(client, {
      fullName: "Yousef Darwish",
      email: "y.darwish@ju.edu.jo",
      phone: "0790000007",
      role: "REQUESTER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO requesters (user_id, department_or_faculty)
       VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [yousefId, "School of Science"],
    );

    // Deactivated account for testing Admin portal status display & login block
    const bilalId = await upsertUser(client, {
      fullName: "Bilal Nassar",
      email: "b.nassar@ju.edu.jo",
      phone: "0790000010",
      role: "REQUESTER",
      passwordHash,
      accountStatus: "DEACTIVATED",
    });
    await client.query(
      `INSERT INTO requesters (user_id, department_or_faculty)
       VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [bilalId, "Deanship of Student Affairs"],
    );

    const coordinatorId = await upsertUser(client, {
      fullName: "Lina Haddad",
      email: "l.haddad@ju.edu.jo",
      phone: "0790000002",
      role: "COORDINATOR",
      passwordHash,
    });
    await client.query(
      `INSERT INTO facility_coordinators (user_id)
       VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [coordinatorId],
    );

    const omarId = await upsertUser(client, {
      fullName: "Omar Al-Zoubi",
      email: "o.alzoubi@ju.edu.jo",
      phone: "0790000003",
      role: "TECHNICIAN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO technicians (user_id, skill, current_location, availability)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE
         SET skill = EXCLUDED.skill,
             current_location = EXCLUDED.current_location`,
      [omarId, "Electrical & HVAC", "KASIT Building", true],
    );

    const khaledId = await upsertUser(client, {
      fullName: "Khaled Abu-Rashed",
      email: "k.aburashed@ju.edu.jo",
      phone: "0790000008",
      role: "TECHNICIAN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO technicians (user_id, skill, current_location, availability)
       VALUES ($1, $2, $3, $4) ON CONFLICT (user_id) DO NOTHING`,
      [khaledId, "Plumbing & Mechanical", "School of Engineering", true],
    );

    const dinaId = await upsertUser(client, {
      fullName: "Dina Al-Fayez",
      email: "d.fayez@ju.edu.jo",
      phone: "0790000009",
      role: "TECHNICIAN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO technicians (user_id, skill, current_location, availability)
       VALUES ($1, $2, $3, $4) ON CONFLICT (user_id) DO NOTHING`,
      [dinaId, "AV & Lab Equipment", "Main Library", false],
    );

    const managerId = await upsertUser(client, {
      fullName: "Rami Qasem",
      email: "r.qasem@ju.edu.jo",
      phone: "0790000004",
      role: "MANAGER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO facility_managers (user_id)
       VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [managerId],
    );

    const adminId = await upsertUser(client, {
      fullName: "Sara Khalil",
      email: "s.khalil@ju.edu.jo",
      phone: "0790000005",
      role: "ADMIN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO system_administrators (user_id)
       VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [adminId],
    );

    // =================================================================
    // 2. CAMPUS BUILDINGS (5), ROOMS (14) & ASSETS (13)
    // =================================================================
    const itBuildingId = await upsertBuilding(
      client,
      "IT",
      "King Abdullah II School of IT (KASIT)",
    );
    const engBuildingId = await upsertBuilding(
      client,
      "ENG",
      "School of Engineering",
    );
    const sciBuildingId = await upsertBuilding(
      client,
      "SCI",
      "School of Science",
    );
    const medBuildingId = await upsertBuilding(
      client,
      "MED",
      "School of Medicine",
    );
    const libBuildingId = await upsertBuilding(
      client,
      "LIB",
      "Main University Library",
    );

    const itLab101 = await upsertRoom(
      client,
      itBuildingId,
      "101",
      "1",
      "Computer Lab",
    );
    const itHall204 = await upsertRoom(
      client,
      itBuildingId,
      "204",
      "2",
      "Lecture Hall",
    );
    const itLab001 = await upsertRoom(
      client,
      itBuildingId,
      "001",
      "G",
      "Computer Lab",
    );
    const itLab002 = await upsertRoom(
      client,
      itBuildingId,
      "002",
      "G",
      "Computer Lab",
    );
    const itAuditorium = await upsertRoom(
      client,
      itBuildingId,
      "AUD",
      "G",
      "Auditorium",
    );
    const itServerRoom = await upsertRoom(
      client,
      itBuildingId,
      "SRV-01",
      "1",
      "Server Room",
    );
    const itElev1 = await upsertRoom(
      client,
      itBuildingId,
      "ELEV-IT",
      "G",
      "Elevator Shaft",
    );
    const engRoom112 = await upsertRoom(
      client,
      engBuildingId,
      "112",
      "1",
      "Workshop",
    );
    const engElevA = await upsertRoom(
      client,
      engBuildingId,
      "ELEV-A",
      "G",
      "Elevator Shaft",
    );
    const engTheatre201 = await upsertRoom(
      client,
      engBuildingId,
      "201",
      "2",
      "Lecture Theatre",
    );
    const sciLab105 = await upsertRoom(
      client,
      sciBuildingId,
      "105",
      "1",
      "Chemistry Lab",
    );
    const medRoom302 = await upsertRoom(
      client,
      medBuildingId,
      "302",
      "3",
      "Seminar Room",
    );
    const libHallG04 = await upsertRoom(
      client,
      libBuildingId,
      "G04",
      "G",
      "Reading Hall",
    );
    const libMech1 = await upsertRoom(
      client,
      libBuildingId,
      "SRV-1",
      "1",
      "Mechanical Room",
    );

    const projectorId = await ensureAsset(
      client,
      itHall204,
      "Epson Ceiling Projector",
      "AV Equipment",
      "GOOD",
      "2028-06-30",
    );
    const acUnitId = await ensureAsset(
      client,
      itLab101,
      "Split AC Unit #2",
      "HVAC",
      "NEEDS_SERVICE",
      "2027-09-15",
    );
    await ensureAsset(
      client,
      itLab001,
      "Lab Workstation UPS Unit #1",
      "Electrical",
      "GOOD",
      "2028-10-01",
    );
    await ensureAsset(
      client,
      itLab002,
      "LED Ceiling Lighting Bank",
      "Lighting",
      "GOOD",
      "2029-02-15",
    );
    await ensureAsset(
      client,
      itAuditorium,
      "Auditorium Audio & AV Rack",
      "AV Equipment",
      "NEEDS_SERVICE",
      "2027-03-31",
    );
    await ensureAsset(
      client,
      itServerRoom,
      "Precision Cooling Unit #1",
      "HVAC",
      "GOOD",
      "2028-11-30",
    );
    await ensureAsset(
      client,
      itElev1,
      "KASIT Passenger Elevator",
      "Elevator",
      "NEEDS_SERVICE",
      "2027-08-20",
    );
    const elevatorId = await ensureAsset(
      client,
      engElevA,
      "Main Passenger Elevator",
      "Elevator",
      "GOOD",
      "2029-01-01",
    );
    const audioSysId = await ensureAsset(
      client,
      engTheatre201,
      "Lecture Hall Audio System",
      "AV Equipment",
      "GOOD",
      "2028-03-20",
    );
    const fumeHoodId = await ensureAsset(
      client,
      sciLab105,
      "Lab Exhaust Fume Hood #1",
      "Electrical",
      "NEEDS_SERVICE",
      "2026-11-30",
    );
    await ensureAsset(
      client,
      medRoom302,
      "Smart Interactive Board",
      "AV Equipment",
      "GOOD",
      "2028-12-01",
    );
    const chillerPumpId = await ensureAsset(
      client,
      libMech1,
      "Central Chiller Pump #1",
      "HVAC",
      "NEEDS_SERVICE",
      "2027-04-15",
    );
    await ensureAsset(
      client,
      libHallG04,
      "Reading Hall Lighting Panel",
      "Lighting",
      "GOOD",
      "2029-05-01",
    );

    // =================================================================
    // 3. SPARE PARTS INVENTORY (8 total, 3 low-stock items)
    // =================================================================
    const partIds = {};
    const parts = [
      ["PART-LED-01", "LED Ceiling Panel 60x60", 18, 5],
      ["PART-AC-CAP", "AC Run Capacitor 45uF", 3, 5], // low stock
      ["PART-PRJ-LMP", "Projector Lamp Module", 6, 2],
      ["PART-ELV-RLY", "Elevator Door Relay 24V", 2, 4], // low stock
      ["PART-MCB-20A", "Circuit Breaker MCB 20A", 14, 5],
      ["PART-PLB-VLV", 'Brass Ball Valve 3/4"', 1, 5], // low stock
      ["PART-HVAC-FLT", "AHU Air Filter 60x60", 12, 4],
      ["PART-ETH-CAT6", "Cat6 Keystone Jack", 25, 10],
    ];
    for (const [code, name, stock, minThreshold] of parts) {
      partIds[code] = await upsertPart(client, code, name, stock, minThreshold);
    }

    // =================================================================
    // 4. PREVENTIVE SCHEDULES (3 total: upcoming, overdue, paused)
    // =================================================================
    await ensureSchedule(client, {
      assetId: acUnitId,
      managerId,
      frequency: "Quarterly",
      offsetDays: 14,
      notes: "Clean filters and inspect refrigerant line.",
    });
    await ensureSchedule(client, {
      assetId: fumeHoodId,
      managerId,
      frequency: "Monthly",
      offsetDays: -5, // overdue
      notes: "Verify airflow velocity and exhaust fan belt tension.",
    });
    await ensureSchedule(client, {
      assetId: elevatorId,
      managerId,
      frequency: "Monthly",
      offsetDays: 30,
      notes: "Paused pending annual external safety inspection.",
      isPaused: true,
    });

    // =================================================================
    // 5. SERVICE REQUESTS (8 total: all statuses, urgencies & buildings)
    // =================================================================

    // REQ-0001: CLOSED + Work Order + Used Part + 5-star Feedback + Cleared Alert
    const req1Id = await insertRequest(client, {
      code: "REQ-2027-0001",
      requesterId,
      reviewedBy: coordinatorId,
      roomId: itHall204,
      assetId: projectorId,
      issueType: "AV Equipment",
      description: "Projector lamp flickers during lectures.",
      preferredContact: "t.mansour@ju.edu.jo",
      urgency: "MEDIUM",
      status: "CLOSED",
      submittedHoursAgo: 144,
      updatedHoursAgo: 94,
    });
    if (req1Id) {
      await insertAuditLog(client, {
        actorId: requesterId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req1Id,
        details: { request_code: "REQ-2027-0001", status: "SUBMITTED" },
        hoursAgo: 144,
      });

      const wo1Id = await insertWorkOrder(client, {
        code: "WO-2027-0001",
        requestId: req1Id,
        coordinatorId,
        technicianId: dinaId,
        urgency: "MEDIUM",
        status: "CLOSED",
        dueHoursFromNow: -96,
        repairNotes:
          "Replaced projector lamp module and reset lamp hour counter.",
        createdHoursAgo: 120,
        updatedHoursAgo: 96,
        completedHoursAgo: 96,
      });
      if (wo1Id) {
        await insertTaskStep(client, {
          workOrderId: wo1Id,
          stepType: "INSPECTION",
          completed: true,
          notes: "Confirmed lamp degradation past rated hours.",
          completedHoursAgo: 112,
        });
        await insertTaskStep(client, {
          workOrderId: wo1Id,
          stepType: "REQUESTER_CONFIRMATION",
          completed: true,
          notes: "Display verified by lecturer.",
          completedHoursAgo: 94,
        });
        await client.query(
          `INSERT INTO part_usage (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval)
           VALUES ($1, $2, 0, 1, FALSE) ON CONFLICT (work_order_id, part_id) DO NOTHING`,
          [wo1Id, partIds["PART-PRJ-LMP"]],
        );
        await client.query(
          `INSERT INTO repair_feedback (request_id, confirmed, rating, comment, submitted_at)
           VALUES ($1, TRUE, 5, $2, NOW() - make_interval(hours => 94))
           ON CONFLICT (request_id) DO NOTHING`,
          [
            req1Id,
            "Projector is bright and clear now. Fixed quickly before my lecture.",
          ],
        );
        const clearedAlert = await client.query(
          `INSERT INTO escalation_alerts (request_id, work_order_id, reason, severity, is_cleared, created_at, cleared_at)
           VALUES (NULL, $1, $2, 'MEDIUM', TRUE, NOW() - make_interval(hours => 104), NOW() - make_interval(hours => 96))
           RETURNING alert_id`,
          [wo1Id, "Work order approached target SLA window before lamp swap."],
        );
        await insertAuditLog(client, {
          actorId: managerId,
          action: "ALERT_CLEARED",
          entityType: "ESCALATION_ALERT",
          recordId: clearedAlert.rows[0].alert_id,
          details: { work_order_code: "WO-2027-0001" },
          hoursAgo: 96,
        });
      }
    }

    // REQ-0002: IN_PROGRESS + SAFETY_CRITICAL + Overdue WO + Active Escalation Alert
    const req2Id = await insertRequest(client, {
      code: "REQ-2027-0002",
      requesterId,
      reviewedBy: coordinatorId,
      roomId: engRoom112,
      issueType: "Electrical",
      description: "Loose wall socket emitting sparks near workshop door.",
      preferredContact: "0790000001",
      urgency: "SAFETY_CRITICAL",
      status: "IN_PROGRESS",
      submittedHoursAgo: 48,
      updatedHoursAgo: 12,
    });
    if (req2Id) {
      await insertAuditLog(client, {
        actorId: requesterId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req2Id,
        details: { request_code: "REQ-2027-0002", urgency: "SAFETY_CRITICAL" },
        hoursAgo: 48,
      });

      const wo2Id = await insertWorkOrder(client, {
        code: "WO-2027-0002",
        requestId: req2Id,
        coordinatorId,
        technicianId: omarId,
        urgency: "SAFETY_CRITICAL",
        status: "IN_PROGRESS",
        dueHoursFromNow: -24, // overdue
        createdHoursAgo: 47,
        updatedHoursAgo: 12,
      });
      if (wo2Id) {
        await insertTaskStep(client, {
          workOrderId: wo2Id,
          stepType: "SAFETY_CHECK",
          completed: true,
          notes: "Sub-panel breaker isolated and tagged out.",
          completedHoursAgo: 44,
        });
        await insertTaskStep(client, {
          workOrderId: wo2Id,
          stepType: "INSPECTION",
          completed: false,
          notes: "Re-terminate socket wiring and replace breaker.",
        });
        await client.query(
          `INSERT INTO part_usage (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval)
           VALUES ($1, $2, 1, 0, FALSE) ON CONFLICT (work_order_id, part_id) DO NOTHING`,
          [wo2Id, partIds["PART-MCB-20A"]],
        );
        const activeAlert = await client.query(
          `INSERT INTO escalation_alerts (request_id, work_order_id, reason, severity, is_cleared, created_at)
           VALUES (NULL, $1, $2, 'SAFETY_CRITICAL', FALSE, NOW() - make_interval(hours => 23))
           RETURNING alert_id`,
          [
            wo2Id,
            "Safety-critical electrical work order passed its target SLA deadline.",
          ],
        );
        await insertAuditLog(client, {
          actorId: null, // automated EscalationTimer entry
          action: "ESCALATION_TRIGGERED",
          entityType: "ESCALATION_ALERT",
          recordId: activeAlert.rows[0].alert_id,
          details: {
            work_order_code: "WO-2027-0002",
            source: "EscalationTimer",
          },
          hoursAgo: 23,
        });
      }
    }

    // REQ-0003: PENDING_VERIFICATION (ready to test Verify modal as Tariq)
    const req3Id = await insertRequest(client, {
      code: "REQ-2027-0003",
      requesterId,
      reviewedBy: coordinatorId,
      roomId: itLab101,
      assetId: acUnitId,
      issueType: "HVAC",
      description: "AC unit blows warm air during afternoon programming labs.",
      preferredContact: "t.mansour@ju.edu.jo",
      urgency: "MEDIUM",
      status: "PENDING_VERIFICATION",
      submittedHoursAgo: 72,
      updatedHoursAgo: 6,
    });
    if (req3Id) {
      await insertAuditLog(client, {
        actorId: requesterId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req3Id,
        details: { request_code: "REQ-2027-0003", status: "SUBMITTED" },
        hoursAgo: 72,
      });

      const wo3Id = await insertWorkOrder(client, {
        code: "WO-2027-0003",
        requestId: req3Id,
        coordinatorId,
        technicianId: omarId,
        urgency: "MEDIUM",
        status: "PENDING_VERIFICATION",
        dueHoursFromNow: 12,
        repairNotes:
          "Replaced faulty run capacitor and cleaned evaporator filters. Tested cooling at 20°C for 30 minutes.",
        createdHoursAgo: 70,
        updatedHoursAgo: 6,
        completedHoursAgo: 6,
      });
      if (wo3Id) {
        await insertTaskStep(client, {
          workOrderId: wo3Id,
          stepType: "INSPECTION",
          completed: true,
          notes: "Run capacitor reading out of tolerance.",
          completedHoursAgo: 48,
        });
        await insertTaskStep(client, {
          workOrderId: wo3Id,
          stepType: "REQUESTER_CONFIRMATION",
          completed: false,
          notes: "Awaiting lab requester sign-off.",
        });
        await client.query(
          `INSERT INTO part_usage (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval)
           VALUES ($1, $2, 0, 1, FALSE) ON CONFLICT (work_order_id, part_id) DO NOTHING`,
          [wo3Id, partIds["PART-AC-CAP"]],
        );
      }
    }

    // REQ-0004: IN_PROGRESS + Pending Purchase Approval (lights up Manager Approvals tab)
    const req4Id = await insertRequest(client, {
      code: "REQ-2027-0004",
      requesterId: nadiaId,
      reviewedBy: coordinatorId,
      roomId: libMech1,
      assetId: chillerPumpId,
      issueType: "Plumbing",
      description:
        "Slow leak detected at the isolation valve feeding the chilled water loop.",
      preferredContact: "n.momani@ju.edu.jo",
      urgency: "HIGH",
      status: "IN_PROGRESS",
      submittedHoursAgo: 40,
      updatedHoursAgo: 8,
    });
    if (req4Id) {
      await insertAuditLog(client, {
        actorId: nadiaId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req4Id,
        details: { request_code: "REQ-2027-0004", urgency: "HIGH" },
        hoursAgo: 40,
      });

      const wo4Id = await insertWorkOrder(client, {
        code: "WO-2027-0004",
        requestId: req4Id,
        coordinatorId,
        technicianId: khaledId,
        urgency: "HIGH",
        status: "IN_PROGRESS",
        dueHoursFromNow: 48,
        createdHoursAgo: 36,
        updatedHoursAgo: 8,
      });
      if (wo4Id) {
        await insertTaskStep(client, {
          workOrderId: wo4Id,
          stepType: "PART_APPROVAL",
          completed: false,
          notes: "Only 1 brass valve in stock; 2 needed for loop isolation.",
        });
        await client.query(
          `INSERT INTO part_usage (work_order_id, part_id, quantity_reserved, quantity_used, needs_purchase_approval)
           VALUES ($1, $2, 2, 0, TRUE) ON CONFLICT (work_order_id, part_id) DO NOTHING`,
          [wo4Id, partIds["PART-PLB-VLV"]],
        );
      }
    }

    // REQ-0005: ASSIGNED (School of Science coverage)
    const req5Id = await insertRequest(client, {
      code: "REQ-2027-0005",
      requesterId: yousefId,
      reviewedBy: coordinatorId,
      roomId: sciLab105,
      assetId: fumeHoodId,
      issueType: "Electrical",
      description:
        "Fume hood control panel displays intermittent airflow alarm.",
      preferredContact: "y.darwish@ju.edu.jo",
      urgency: "HIGH",
      status: "ASSIGNED",
      submittedHoursAgo: 20,
      updatedHoursAgo: 10,
    });
    if (req5Id) {
      await insertAuditLog(client, {
        actorId: yousefId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req5Id,
        details: { request_code: "REQ-2027-0005", urgency: "HIGH" },
        hoursAgo: 20,
      });

      const wo5Id = await insertWorkOrder(client, {
        code: "WO-2027-0005",
        requestId: req5Id,
        coordinatorId,
        technicianId: omarId,
        urgency: "HIGH",
        status: "ASSIGNED",
        dueHoursFromNow: 24,
        createdHoursAgo: 18,
        updatedHoursAgo: 10,
      });
      if (wo5Id) {
        await insertTaskStep(client, {
          workOrderId: wo5Id,
          stepType: "SAFETY_CHECK",
          completed: false,
          notes: "Confirm lab clearance before servicing hood exhaust circuit.",
        });
      }
    }

    // REQ-0006: REVIEWED (ready for Coordinator to dispatch)
    const req6Id = await insertRequest(client, {
      code: "REQ-2027-0006",
      requesterId: nadiaId,
      reviewedBy: coordinatorId,
      roomId: engTheatre201,
      assetId: audioSysId,
      issueType: "AV Equipment",
      description:
        "Wireless lapel microphone cuts out at the back of the theatre.",
      preferredContact: "n.momani@ju.edu.jo",
      urgency: "LOW",
      status: "REVIEWED",
      submittedHoursAgo: 16,
      updatedHoursAgo: 9,
    });
    if (req6Id) {
      await insertAuditLog(client, {
        actorId: nadiaId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req6Id,
        details: { request_code: "REQ-2027-0006", status: "REVIEWED" },
        hoursAgo: 16,
      });
    }

    // REQ-0007: SUBMITTED (fresh unassigned critical item for Coordinator triage)
    const req7Id = await insertRequest(client, {
      code: "REQ-2027-0007",
      requesterId: yousefId,
      roomId: engElevA,
      assetId: elevatorId,
      issueType: "Elevator",
      description:
        "Elevator doors briefly hesitate before closing on the ground floor.",
      preferredContact: "0790000007",
      urgency: "SAFETY_CRITICAL",
      status: "SUBMITTED",
      submittedHoursAgo: 3,
      updatedHoursAgo: 3,
    });
    if (req7Id) {
      await insertAuditLog(client, {
        actorId: yousefId,
        action: "REQUEST_SUBMITTED",
        entityType: "SERVICE_REQUEST",
        recordId: req7Id,
        details: { request_code: "REQ-2027-0007", urgency: "SAFETY_CRITICAL" },
        hoursAgo: 3,
      });
    }

    // REQ-0008: REJECTED (School of Medicine coverage)
    const req8Id = await insertRequest(client, {
      code: "REQ-2027-0008",
      requesterId,
      reviewedBy: coordinatorId,
      roomId: medRoom302,
      issueType: "Furniture",
      description:
        "Requesting replacement ergonomic chairs for Seminar Room 302.",
      preferredContact: "t.mansour@ju.edu.jo",
      urgency: "LOW",
      status: "REJECTED",
      rejectionReason:
        "Already scheduled under the planned semester furniture replacement budget.",
      submittedHoursAgo: 30,
      updatedHoursAgo: 26,
    });
    if (req8Id) {
      await insertAuditLog(client, {
        actorId: coordinatorId,
        action: "REQUEST_REJECTED",
        entityType: "SERVICE_REQUEST",
        recordId: req8Id,
        details: { request_code: "REQ-2027-0008", status: "REJECTED" },
        hoursAgo: 26,
      });
    }

    await client.query("COMMIT");
    console.log("University of Jordan seed completed successfully.");
    console.log("All accounts use password: CampusOps123!");
    console.log("Core Quick-Fill accounts (@ju.edu.jo):");
    console.log("  REQUESTER:   t.mansour@ju.edu.jo (Tariq Mansour)");
    console.log("  COORDINATOR: l.haddad@ju.edu.jo (Lina Haddad)");
    console.log("  TECHNICIAN:  o.alzoubi@ju.edu.jo (Omar Al-Zoubi)");
    console.log("  MANAGER:     r.qasem@ju.edu.jo (Rami Qasem)");
    console.log("  ADMIN:       s.khalil@ju.edu.jo (Sara Khalil)");
    console.log("Additional UJ accounts (@ju.edu.jo):");
    console.log("  REQUESTER:   n.momani@ju.edu.jo (Dr. Nadia Al-Momani)");
    console.log("  REQUESTER:   y.darwish@ju.edu.jo (Yousef Darwish)");
    console.log(
      "  REQUESTER:   b.nassar@ju.edu.jo (Bilal Nassar - DEACTIVATED)",
    );
    console.log("  TECHNICIAN:  k.aburashed@ju.edu.jo (Khaled Abu-Rashed)");
    console.log("  TECHNICIAN:  d.fayez@ju.edu.jo (Dina Al-Fayez)");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runSeed();
