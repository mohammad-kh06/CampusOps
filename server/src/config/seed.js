const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const bcrypt = require("bcryptjs");
const pool = require("./db");

const DEV_PASSWORD = "CampusOps123!";

async function upsertUser(
  client,
  { fullName, email, phone, role, passwordHash },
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
     VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
     RETURNING user_id`,
    [fullName, email, phone, passwordHash, role],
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

async function runSeed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(DEV_PASSWORD, 10);

    // 1. Users & role subtype records (1 test account per role)
    const requesterId = await upsertUser(client, {
      fullName: "Tariq Mansour",
      email: "requester@campusops.edu",
      phone: "0790000001",
      role: "REQUESTER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO requesters (user_id, department_or_faculty)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING`,
      [requesterId, "Faculty of Information Technology"],
    );

    const coordinatorId = await upsertUser(client, {
      fullName: "Lina Haddad",
      email: "coordinator@campusops.edu",
      phone: "0790000002",
      role: "COORDINATOR",
      passwordHash,
    });
    await client.query(
      `INSERT INTO facility_coordinators (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [coordinatorId],
    );

    const technicianId = await upsertUser(client, {
      fullName: "Omar Al-Zoubi",
      email: "technician@campusops.edu",
      phone: "0790000003",
      role: "TECHNICIAN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO technicians (user_id, skill, current_location, availability)
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (user_id) DO NOTHING`,
      [technicianId, "Electrical & HVAC", "IT Building"],
    );

    const managerId = await upsertUser(client, {
      fullName: "Rami Qasem",
      email: "manager@campusops.edu",
      phone: "0790000004",
      role: "MANAGER",
      passwordHash,
    });
    await client.query(
      `INSERT INTO facility_managers (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [managerId],
    );

    const adminId = await upsertUser(client, {
      fullName: "Sara Khalil",
      email: "admin@campusops.edu",
      phone: "0790000005",
      role: "ADMIN",
      passwordHash,
    });
    await client.query(
      `INSERT INTO system_administrators (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [adminId],
    );

    // 2. Campus Buildings, Rooms & Assets
    const itBuildingId = await upsertBuilding(
      client,
      "IT",
      "Information Technology Building",
    );
    const engBuildingId = await upsertBuilding(
      client,
      "ENG",
      "Engineering Building",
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
      engElevA,
      "Main Passenger Elevator",
      "Elevator",
      "GOOD",
      "2029-01-01",
    );

    // 3. Spare Parts (includes 1 low-stock item for alert testing)
    const parts = [
      ["PART-LED-01", "LED Ceiling Panel 60x60", 18, 5],
      ["PART-AC-CAP", "AC Run Capacitor 45uF", 3, 5],
      ["PART-PRJ-LMP", "Projector Lamp Module", 6, 2],
    ];
    for (const [code, name, stock, minThreshold] of parts) {
      await client.query(
        `INSERT INTO spare_parts (part_code, part_name, quantity_in_stock, minimum_threshold)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (part_code) DO NOTHING`,
        [code, name, stock, minThreshold],
      );
    }

    // 4. Sample Preventive Checkup Schedule
    const existingSchedule = await client.query(
      "SELECT schedule_id FROM maintenance_schedules WHERE asset_id = $1 LIMIT 1",
      [acUnitId],
    );
    if (existingSchedule.rows.length === 0) {
      await client.query(
        `INSERT INTO maintenance_schedules (asset_id, created_by, frequency, next_checkup_date, notes)
         VALUES ($1, $2, $3, CURRENT_DATE + INTERVAL '14 days', $4)`,
        [
          acUnitId,
          managerId,
          "Quarterly",
          "Clean filters and inspect refrigerant line",
        ],
      );
    }

    // 5. Two Sample Service Requests + initial audit logs
    const req1 = await client.query(
      `INSERT INTO service_requests
         (request_code, requester_id, room_id, asset_id, issue_type, description, preferred_contact, urgency_level, status)
       VALUES
         ('REQ-2027-0001', $1, $2, $3, 'AV Equipment', 'Projector lamp flickers during lectures.', 'requester@campusops.edu', 'MEDIUM', 'SUBMITTED')
       ON CONFLICT (request_code) DO NOTHING
       RETURNING request_id`,
      [requesterId, itHall204, projectorId],
    );
    if (req1.rows.length > 0) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REQUEST_SUBMITTED', 'SERVICE_REQUEST', $2, $3::jsonb)`,
        [
          requesterId,
          req1.rows[0].request_id,
          JSON.stringify({
            request_code: "REQ-2027-0001",
            status: "SUBMITTED",
          }),
        ],
      );
    }

    const req2 = await client.query(
      `INSERT INTO service_requests
         (request_code, requester_id, room_id, asset_id, issue_type, description, preferred_contact, urgency_level, status)
       VALUES
         ('REQ-2027-0002', $1, $2, NULL, 'Electrical', 'Loose wall socket emitting sparks near door.', '0790000001', 'SAFETY_CRITICAL', 'SUBMITTED')
       ON CONFLICT (request_code) DO NOTHING
       RETURNING request_id`,
      [requesterId, engRoom112],
    );
    if (req2.rows.length > 0) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'REQUEST_SUBMITTED', 'SERVICE_REQUEST', $2, $3::jsonb)`,
        [
          requesterId,
          req2.rows[0].request_id,
          JSON.stringify({
            request_code: "REQ-2027-0002",
            urgency: "SAFETY_CRITICAL",
          }),
        ],
      );
    }

    await client.query("COMMIT");
    console.log("Seed completed successfully.");
    console.log("Test accounts (all use password: CampusOps123!):");
    console.log("  REQUESTER:   requester@campusops.edu");
    console.log("  COORDINATOR: coordinator@campusops.edu");
    console.log("  TECHNICIAN:  technician@campusops.edu");
    console.log("  MANAGER:     manager@campusops.edu");
    console.log("  ADMIN:       admin@campusops.edu");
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
