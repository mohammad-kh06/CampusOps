const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../../config/db");
const { authenticate, authorize } = require("../../middleware/auth");

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ALLOWED_ROLES = new Set([
  "REQUESTER",
  "COORDINATOR",
  "TECHNICIAN",
  "MANAGER",
  "ADMIN",
]);
const ALLOWED_ACCOUNT_STATUS = new Set(["ACTIVE", "DEACTIVATED"]);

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

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function fetchUserById(clientOrPool, userId) {
  const result = await clientOrPool.query(
    `SELECT
       u.user_id,
       u.full_name,
       u.email,
       u.phone_number,
       u.role,
       u.account_status,
       u.created_at,
       u.updated_at,
       req.department_or_faculty,
       tech.skill,
       tech.current_location,
       tech.availability
     FROM users u
     LEFT JOIN requesters req ON req.user_id = u.user_id
     LEFT JOIN technicians tech ON tech.user_id = u.user_id
     WHERE u.user_id = $1`,
    [userId],
  );
  return result.rows[0] || null;
}

// GET /api/admin/summary - account counts and audit activity KPIs
router.get("/summary", authenticate, authorize("ADMIN"), async (req, res) => {
  try {
    const [usersSummaryRes, rolesRes, auditSummaryRes] = await Promise.all([
      pool.query(`
          SELECT
            COUNT(*)::int AS total_users,
            COUNT(*) FILTER (WHERE account_status = 'ACTIVE')::int AS active_users,
            COUNT(*) FILTER (WHERE account_status = 'DEACTIVATED')::int AS deactivated_users
          FROM users
        `),
      pool.query(`
          SELECT
            role,
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE account_status = 'ACTIVE')::int AS active
          FROM users
          GROUP BY role
          ORDER BY role ASC
        `),
      pool.query(`
          SELECT
            COUNT(*)::int AS total_audit_logs,
            COUNT(*) FILTER (
              WHERE created_at >= NOW() - INTERVAL '24 hours'
            )::int AS logs_last_24h,
            COUNT(*) FILTER (WHERE actor_id IS NULL)::int AS system_logs
          FROM audit_logs
        `),
    ]);

    return res.json({
      ...usersSummaryRes.rows[0],
      ...auditSummaryRes.rows[0],
      by_role: rolesRes.rows,
    });
  } catch (err) {
    console.error("Failed to load admin summary:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/admin/users - list users with optional role, status, and search filters
router.get("/users", authenticate, authorize("ADMIN"), async (req, res) => {
  try {
    const { role, status, search } = req.query;
    const conditions = [];
    const params = [];

    if (typeof role === "string" && role !== "ALL") {
      if (!ALLOWED_ROLES.has(role)) {
        return res.status(400).json({ error: "Invalid role filter." });
      }
      params.push(role);
      conditions.push(`u.role = $${params.length}`);
    }

    if (typeof status === "string" && status !== "ALL") {
      if (!ALLOWED_ACCOUNT_STATUS.has(status)) {
        return res.status(400).json({ error: "Invalid status filter." });
      }
      params.push(status);
      conditions.push(`u.account_status = $${params.length}`);
    }

    if (typeof search === "string" && search.trim() !== "") {
      params.push(`%${escapeLikePattern(search.trim())}%`);
      conditions.push(
        `(u.full_name ILIKE $${params.length} ESCAPE '\\' OR u.email ILIKE $${params.length} ESCAPE '\\')`,
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await pool.query(
      `SELECT
           u.user_id,
           u.full_name,
           u.email,
           u.phone_number,
           u.role,
           u.account_status,
           u.created_at,
           u.updated_at,
           req.department_or_faculty,
           tech.skill,
           tech.current_location,
           tech.availability
         FROM users u
         LEFT JOIN requesters req ON req.user_id = u.user_id
         LEFT JOIN technicians tech ON tech.user_id = u.user_id
         ${whereClause}
         ORDER BY
           CASE u.account_status WHEN 'ACTIVE' THEN 1 ELSE 2 END,
           CASE u.role
             WHEN 'ADMIN' THEN 1
             WHEN 'MANAGER' THEN 2
             WHEN 'COORDINATOR' THEN 3
             WHEN 'TECHNICIAN' THEN 4
             ELSE 5
           END,
           u.full_name ASC`,
      params,
    );

    return res.json({ users: result.rows });
  } catch (err) {
    console.error("Failed to list users:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// POST /api/admin/users - create user account and matching role subtype row
router.post("/users", authenticate, authorize("ADMIN"), async (req, res) => {
  const {
    full_name: rawName,
    email: rawEmail,
    phone_number: rawPhone,
    password: rawPassword,
    role,
    department_or_faculty: rawDepartment,
    skill: rawSkill,
    current_location: rawLocation,
    availability: rawAvailability = true,
  } = req.body || {};

  if (
    typeof rawName !== "string" ||
    !rawName.trim() ||
    rawName.trim().length > 120
  ) {
    return res.status(400).json({
      error: "Full name is required (max 120 characters).",
    });
  }

  if (typeof rawEmail !== "string") {
    return res
      .status(400)
      .json({ error: "A valid email address is required." });
  }
  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length > 150 || !EMAIL_REGEX.test(email)) {
    return res.status(400).json({
      error: "Please enter a valid email address (max 150 characters).",
    });
  }

  let phoneNumber = null;
  if (
    rawPhone !== undefined &&
    rawPhone !== null &&
    String(rawPhone).trim() !== ""
  ) {
    const trimmedPhone = String(rawPhone).trim();
    if (trimmedPhone.length > 30) {
      return res.status(400).json({
        error: "Phone number must be 30 characters or fewer.",
      });
    }
    phoneNumber = trimmedPhone;
  }

  if (
    typeof rawPassword !== "string" ||
    rawPassword.length < 8 ||
    rawPassword.length > 128
  ) {
    return res.status(400).json({
      error: "Password must be between 8 and 128 characters.",
    });
  }

  if (typeof role !== "string" || !ALLOWED_ROLES.has(role)) {
    return res.status(400).json({
      error:
        "Role must be REQUESTER, COORDINATOR, TECHNICIAN, MANAGER, or ADMIN.",
    });
  }

  let departmentOrFaculty = null;
  let skill = null;
  let currentLocation = null;
  let availability = true;

  if (role === "REQUESTER") {
    if (
      typeof rawDepartment !== "string" ||
      !rawDepartment.trim() ||
      rawDepartment.trim().length > 120
    ) {
      return res.status(400).json({
        error:
          "Department or faculty is required for requesters (max 120 characters).",
      });
    }
    departmentOrFaculty = rawDepartment.trim();
  }

  if (role === "TECHNICIAN") {
    if (
      typeof rawSkill !== "string" ||
      !rawSkill.trim() ||
      rawSkill.trim().length > 100
    ) {
      return res.status(400).json({
        error:
          "Skill specialty is required for technicians (max 100 characters).",
      });
    }
    skill = rawSkill.trim();

    if (
      rawLocation !== undefined &&
      rawLocation !== null &&
      String(rawLocation).trim() !== ""
    ) {
      const trimmedLoc = String(rawLocation).trim();
      if (trimmedLoc.length > 120) {
        return res.status(400).json({
          error: "Current location must be 120 characters or fewer.",
        });
      }
      currentLocation = trimmedLoc;
    }

    if (typeof rawAvailability !== "boolean") {
      return res.status(400).json({
        error: "availability must be a boolean.",
      });
    }
    availability = rawAvailability;
  }

  const client = await pool.connect();
  try {
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    await client.query("BEGIN");

    const insertUserRes = await client.query(
      `INSERT INTO users
           (full_name, email, phone_number, password_hash, role, account_status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', NOW(), NOW())
         RETURNING user_id`,
      [rawName.trim(), email, phoneNumber, passwordHash, role],
    );

    const newUserId = insertUserRes.rows[0].user_id;

    if (role === "REQUESTER") {
      await client.query(
        `INSERT INTO requesters (user_id, department_or_faculty)
           VALUES ($1, $2)`,
        [newUserId, departmentOrFaculty],
      );
    } else if (role === "COORDINATOR") {
      await client.query(
        `INSERT INTO facility_coordinators (user_id) VALUES ($1)`,
        [newUserId],
      );
    } else if (role === "TECHNICIAN") {
      await client.query(
        `INSERT INTO technicians (user_id, skill, current_location, availability)
           VALUES ($1, $2, $3, $4)`,
        [newUserId, skill, currentLocation, availability],
      );
    } else if (role === "MANAGER") {
      await client.query(
        `INSERT INTO facility_managers (user_id) VALUES ($1)`,
        [newUserId],
      );
    } else if (role === "ADMIN") {
      await client.query(
        `INSERT INTO system_administrators (user_id) VALUES ($1)`,
        [newUserId],
      );
    }

    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'USER_CREATED', 'USER', $2, $3::jsonb)`,
      [
        req.user.user_id,
        newUserId,
        JSON.stringify({
          full_name: rawName.trim(),
          email,
          role,
          department_or_faculty: departmentOrFaculty,
          skill,
        }),
      ],
    );

    const createdUser = await fetchUserById(client, newUserId);
    await client.query("COMMIT");
    return res.status(201).json({ user: createdUser });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") {
      return res.status(409).json({
        error: "An account with that email address already exists.",
      });
    }
    console.error("Failed to create user:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  } finally {
    client.release();
  }
});

// PATCH /api/admin/users/:id - update profile details, role-specific fields, or reset password
router.patch(
  "/users/:id",
  authenticate,
  authorize("ADMIN"),
  async (req, res) => {
    const { id } = req.params;
    const {
      full_name: rawName,
      email: rawEmail,
      phone_number: rawPhone,
      password: rawPassword,
      role: rawRole,
      department_or_faculty: rawDepartment,
      skill: rawSkill,
      current_location: rawLocation,
      availability: rawAvailability,
    } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT user_id, full_name, email, phone_number, role, account_status
         FROM users
         WHERE user_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "User not found." });
      }

      const existing = existingRes.rows[0];

      if (rawRole !== undefined && rawRole !== existing.role) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error:
            "Changing an existing user role is not supported. Deactivate this account and create a new one instead.",
        });
      }

      let nextName = existing.full_name;
      let nextEmail = existing.email;
      let nextPhone = existing.phone_number;
      let nextPasswordHash = null;
      const updatedFields = [];

      if (rawName !== undefined) {
        if (
          typeof rawName !== "string" ||
          !rawName.trim() ||
          rawName.trim().length > 120
        ) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Full name must be 1 to 120 characters.",
          });
        }
        nextName = rawName.trim();
        if (nextName !== existing.full_name) updatedFields.push("full_name");
      }

      if (rawEmail !== undefined) {
        if (typeof rawEmail !== "string") {
          await client.query("ROLLBACK");
          return res.status(400).json({ error: "Email must be a string." });
        }
        const normalizedEmail = rawEmail.trim().toLowerCase();
        if (
          !normalizedEmail ||
          normalizedEmail.length > 150 ||
          !EMAIL_REGEX.test(normalizedEmail)
        ) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Please enter a valid email address (max 150 characters).",
          });
        }
        nextEmail = normalizedEmail;
        if (nextEmail !== existing.email) updatedFields.push("email");
      }

      if (rawPhone !== undefined) {
        if (rawPhone === null || String(rawPhone).trim() === "") {
          nextPhone = null;
        } else {
          const trimmedPhone = String(rawPhone).trim();
          if (trimmedPhone.length > 30) {
            await client.query("ROLLBACK");
            return res.status(400).json({
              error: "Phone number must be 30 characters or fewer.",
            });
          }
          nextPhone = trimmedPhone;
        }
        if (nextPhone !== existing.phone_number) {
          updatedFields.push("phone_number");
        }
      }

      if (
        rawPassword !== undefined &&
        rawPassword !== null &&
        rawPassword !== ""
      ) {
        if (
          typeof rawPassword !== "string" ||
          rawPassword.length < 8 ||
          rawPassword.length > 128
        ) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Password must be between 8 and 128 characters.",
          });
        }
        nextPasswordHash = await bcrypt.hash(rawPassword, 10);
        updatedFields.push("password");
      }

      if (nextPasswordHash) {
        await client.query(
          `UPDATE users
           SET
             full_name = $1,
             email = $2,
             phone_number = $3,
             password_hash = $4,
             updated_at = NOW()
           WHERE user_id = $5`,
          [nextName, nextEmail, nextPhone, nextPasswordHash, id],
        );
      } else {
        await client.query(
          `UPDATE users
           SET
             full_name = $1,
             email = $2,
             phone_number = $3,
             updated_at = NOW()
           WHERE user_id = $4`,
          [nextName, nextEmail, nextPhone, id],
        );
      }

      if (existing.role === "REQUESTER" && rawDepartment !== undefined) {
        if (
          typeof rawDepartment !== "string" ||
          !rawDepartment.trim() ||
          rawDepartment.trim().length > 120
        ) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Department or faculty must be 1 to 120 characters.",
          });
        }
        await client.query(
          `INSERT INTO requesters (user_id, department_or_faculty)
           VALUES ($1, $2)
           ON CONFLICT (user_id)
           DO UPDATE SET department_or_faculty = EXCLUDED.department_or_faculty`,
          [id, rawDepartment.trim()],
        );
        updatedFields.push("department_or_faculty");
      }

      if (
        existing.role === "TECHNICIAN" &&
        (rawSkill !== undefined ||
          rawLocation !== undefined ||
          rawAvailability !== undefined)
      ) {
        const techRes = await client.query(
          `SELECT skill, current_location, availability
           FROM technicians
           WHERE user_id = $1
           FOR UPDATE`,
          [id],
        );
        const currentTech = techRes.rows[0] || {
          skill: "",
          current_location: null,
          availability: true,
        };

        let nextSkill = currentTech.skill;
        let nextLocation = currentTech.current_location;
        let nextAvailability = currentTech.availability;

        if (rawSkill !== undefined) {
          if (
            typeof rawSkill !== "string" ||
            !rawSkill.trim() ||
            rawSkill.trim().length > 100
          ) {
            await client.query("ROLLBACK");
            return res.status(400).json({
              error: "Skill specialty must be 1 to 100 characters.",
            });
          }
          nextSkill = rawSkill.trim();
          updatedFields.push("skill");
        }

        if (rawLocation !== undefined) {
          if (rawLocation === null || String(rawLocation).trim() === "") {
            nextLocation = null;
          } else {
            const trimmedLoc = String(rawLocation).trim();
            if (trimmedLoc.length > 120) {
              await client.query("ROLLBACK");
              return res.status(400).json({
                error: "Current location must be 120 characters or fewer.",
              });
            }
            nextLocation = trimmedLoc;
          }
          updatedFields.push("current_location");
        }

        if (rawAvailability !== undefined) {
          if (typeof rawAvailability !== "boolean") {
            await client.query("ROLLBACK");
            return res.status(400).json({
              error: "availability must be a boolean.",
            });
          }
          nextAvailability = rawAvailability;
          updatedFields.push("availability");
        }

        if (!nextSkill) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "Skill specialty is required for technicians.",
          });
        }

        await client.query(
          `INSERT INTO technicians (user_id, skill, current_location, availability)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id)
           DO UPDATE SET
             skill = EXCLUDED.skill,
             current_location = EXCLUDED.current_location,
             availability = EXCLUDED.availability`,
          [id, nextSkill, nextLocation, nextAvailability],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, 'USER_UPDATED', 'USER', $2, $3::jsonb)`,
        [
          req.user.user_id,
          id,
          JSON.stringify({
            email: nextEmail,
            role: existing.role,
            updated_fields: [...new Set(updatedFields)],
            password_reset: Boolean(nextPasswordHash),
          }),
        ],
      );

      const updatedUser = await fetchUserById(client, id);
      await client.query("COMMIT");
      return res.json({ user: updatedUser });
    } catch (err) {
      await client.query("ROLLBACK");
      if (err.code === "23505") {
        return res.status(409).json({
          error: "Another account already uses that email address.",
        });
      }
      console.error("Failed to update user:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// PATCH /api/admin/users/:id/status - activate or deactivate a user account
router.patch(
  "/users/:id/status",
  authenticate,
  authorize("ADMIN"),
  async (req, res) => {
    const { id } = req.params;
    const { account_status: accountStatus } = req.body || {};

    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    if (
      typeof accountStatus !== "string" ||
      !ALLOWED_ACCOUNT_STATUS.has(accountStatus)
    ) {
      return res.status(400).json({
        error: "account_status must be ACTIVE or DEACTIVATED.",
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query(
        `SELECT user_id, full_name, email, role, account_status
         FROM users
         WHERE user_id = $1
         FOR UPDATE`,
        [id],
      );

      if (existingRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "User not found." });
      }

      const existing = existingRes.rows[0];
      if (existing.account_status === accountStatus) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Account is already ${accountStatus}.`,
        });
      }

      if (accountStatus === "DEACTIVATED") {
        if (id === req.user.user_id) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            error: "You cannot deactivate your own administrator account.",
          });
        }

        if (existing.role === "ADMIN") {
          const activeAdminsRes = await client.query(
            `SELECT user_id
             FROM users
             WHERE role = 'ADMIN' AND account_status = 'ACTIVE'
             FOR UPDATE`,
          );
          if (activeAdminsRes.rows.length <= 1) {
            await client.query("ROLLBACK");
            return res.status(409).json({
              error: "Cannot deactivate the last active administrator account.",
            });
          }
        }
      }

      await client.query(
        `UPDATE users
         SET account_status = $1, updated_at = NOW()
         WHERE user_id = $2`,
        [accountStatus, id],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
         VALUES ($1, $2, 'USER', $3, $4::jsonb)`,
        [
          req.user.user_id,
          accountStatus === "DEACTIVATED"
            ? "USER_DEACTIVATED"
            : "USER_ACTIVATED",
          id,
          JSON.stringify({
            full_name: existing.full_name,
            email: existing.email,
            role: existing.role,
            previous_status: existing.account_status,
            account_status: accountStatus,
          }),
        ],
      );

      const updatedUser = await fetchUserById(client, id);
      await client.query("COMMIT");
      return res.json({ user: updatedUser });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Failed to update user status:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    } finally {
      client.release();
    }
  },
);

// GET /api/admin/audit-logs - read-only filterable audit log viewer
router.get(
  "/audit-logs",
  authenticate,
  authorize("ADMIN"),
  async (req, res) => {
    try {
      const {
        action,
        entity_type: entityType,
        actor_id: actorId,
        search,
        from_date: fromDate,
        to_date: toDate,
        limit: rawLimit,
        offset: rawOffset,
      } = req.query;

      const parsedLimit = rawLimit ? Number.parseInt(String(rawLimit), 10) : 50;
      const parsedOffset = rawOffset
        ? Number.parseInt(String(rawOffset), 10)
        : 0;
      const limit =
        Number.isInteger(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 200
          ? parsedLimit
          : 50;
      const offset =
        Number.isInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;

      const conditions = [];
      const params = [];

      if (
        typeof action === "string" &&
        action !== "ALL" &&
        action.trim() !== ""
      ) {
        params.push(action.trim());
        conditions.push(`al.action = $${params.length}`);
      }

      if (
        typeof entityType === "string" &&
        entityType !== "ALL" &&
        entityType.trim() !== ""
      ) {
        params.push(entityType.trim());
        conditions.push(`al.entity_type = $${params.length}`);
      }

      if (
        typeof actorId === "string" &&
        actorId !== "ALL" &&
        actorId.trim() !== ""
      ) {
        if (actorId === "SYSTEM") {
          conditions.push("al.actor_id IS NULL");
        } else if (!UUID_REGEX.test(actorId)) {
          return res.status(400).json({ error: "Invalid actor_id filter." });
        } else {
          params.push(actorId);
          conditions.push(`al.actor_id = $${params.length}`);
        }
      }

      if (typeof fromDate === "string" && fromDate.trim() !== "") {
        const trimmed = fromDate.trim();
        if (!isValidIsoDate(trimmed)) {
          return res.status(400).json({
            error: "from_date must be a valid YYYY-MM-DD date.",
          });
        }
        params.push(trimmed);
        conditions.push(
          `al.created_at >= ($${params.length}::date)::timestamp AT TIME ZONE 'Asia/Amman'`,
        );
      }

      if (typeof toDate === "string" && toDate.trim() !== "") {
        const trimmed = toDate.trim();
        if (!isValidIsoDate(trimmed)) {
          return res.status(400).json({
            error: "to_date must be a valid YYYY-MM-DD date.",
          });
        }
        params.push(trimmed);
        conditions.push(
          `al.created_at < (($${params.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Amman')`,
        );
      }

      if (
        typeof fromDate === "string" &&
        typeof toDate === "string" &&
        fromDate.trim() !== "" &&
        toDate.trim() !== "" &&
        fromDate.trim() > toDate.trim()
      ) {
        return res.status(400).json({
          error: "from_date cannot be later than to_date.",
        });
      }

      if (typeof search === "string" && search.trim() !== "") {
        params.push(`%${escapeLikePattern(search.trim())}%`);
        const p = `$${params.length}`;
        conditions.push(
          `(al.action ILIKE ${p} ESCAPE '\\'
            OR al.entity_type ILIKE ${p} ESCAPE '\\'
            OR al.record_id::text ILIKE ${p} ESCAPE '\\'
            OR al.details::text ILIKE ${p} ESCAPE '\\'
            OR COALESCE(u.full_name, 'System (Automated)') ILIKE ${p} ESCAPE '\\'
            OR COALESCE(u.email, '') ILIKE ${p} ESCAPE '\\')`,
        );
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const countQuery = pool.query(
        `SELECT COUNT(*)::int AS total
         FROM audit_logs al
         LEFT JOIN users u ON u.user_id = al.actor_id
         ${whereClause}`,
        params,
      );

      const dataParams = [...params, limit, offset];
      const dataQuery = pool.query(
        `SELECT
           al.log_id,
           al.actor_id,
           COALESCE(u.full_name, 'System (Automated)') AS actor_name,
           u.email AS actor_email,
           u.role AS actor_role,
           al.action,
           al.entity_type,
           al.record_id,
           al.details,
           al.created_at
         FROM audit_logs al
         LEFT JOIN users u ON u.user_id = al.actor_id
         ${whereClause}
         ORDER BY al.created_at DESC, al.log_id DESC
         LIMIT $${params.length + 1}
         OFFSET $${params.length + 2}`,
        dataParams,
      );

      const [countRes, dataRes, actionsRes, entitiesRes, actorsRes] =
        await Promise.all([
          countQuery,
          dataQuery,
          pool.query(
            `SELECT DISTINCT action FROM audit_logs ORDER BY action ASC`,
          ),
          pool.query(
            `SELECT DISTINCT entity_type FROM audit_logs ORDER BY entity_type ASC`,
          ),
          pool.query(`
            SELECT DISTINCT u.user_id, u.full_name, u.role
            FROM audit_logs al
            JOIN users u ON u.user_id = al.actor_id
            ORDER BY u.full_name ASC
          `),
        ]);

      return res.json({
        logs: dataRes.rows,
        total: countRes.rows[0].total,
        limit,
        offset,
        facets: {
          actions: actionsRes.rows.map((r) => r.action),
          entity_types: entitiesRes.rows.map((r) => r.entity_type),
          actors: actorsRes.rows,
        },
      });
    } catch (err) {
      console.error("Failed to load audit logs:", err.message);
      return res.status(500).json({ error: "Internal server error." });
    }
  },
);

module.exports = router;
