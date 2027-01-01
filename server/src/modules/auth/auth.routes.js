const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../../config/db");
const { authenticate } = require("../../middleware/auth");

const router = express.Router();

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res
        .status(400)
        .json({ error: "Email and password are required." });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is missing from server/.env");
      return res
        .status(500)
        .json({ error: "Server authentication is misconfigured." });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await pool.query(
      `SELECT user_id, full_name, email, phone_number, password_hash, role, account_status
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    if (user.account_status !== "ACTIVE") {
      return res.status(403).json({
        error:
          "This account has been deactivated. Contact a system administrator.",
      });
    }

    const token = jwt.sign(
      { sub: user.user_id, role: user.role },
      process.env.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "8h" },
    );

    await pool.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
       VALUES ($1, 'USER_LOGIN', 'USER', $1, $2::jsonb)`,
      [user.user_id, JSON.stringify({ role: user.role })],
    );

    return res.json({
      token,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        phone_number: user.phone_number,
        role: user.role,
        account_status: user.account_status,
      },
    });
  } catch (err) {
    console.error("Login failed:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/auth/me
router.get("/me", authenticate, async (req, res) => {
  return res.json({ user: req.user });
});

// GET /api/auth/profile — fetch the logged-in user's profile (no password hash)
router.get("/profile", authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         u.user_id,
         u.full_name,
         u.email,
         u.phone_number,
         u.role,
         u.account_status,
         r.department_or_faculty,
         t.skill,
         t.current_location,
         t.availability
       FROM users u
       LEFT JOIN requesters r ON r.user_id = u.user_id
       LEFT JOIN technicians t ON t.user_id = u.user_id
       WHERE u.user_id = $1`,
      [req.user.user_id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Account not found." });
    }

    return res.json({ user: result.rows[0] });
  } catch (err) {
    console.error("Failed to fetch profile:", err.message);
    return res.status(500).json({ error: "Unable to load profile." });
  }
});

// PATCH /api/auth/profile — update full name, phone number, and/or password
router.patch("/profile", authenticate, async (req, res) => {
  const userId = req.user.user_id;
  const { current_password, full_name, phone_number, new_password } =
    req.body || {};

  if (typeof current_password !== "string" || current_password.length === 0) {
    return res
      .status(400)
      .json({ error: "Please enter your current password to save changes." });
  }

  const trimmedName = typeof full_name === "string" ? full_name.trim() : "";
  if (trimmedName.length === 0 || trimmedName.length > 120) {
    return res.status(400).json({
      error: "Full name is required and must be 120 characters or fewer.",
    });
  }

  if (
    phone_number !== undefined &&
    phone_number !== null &&
    typeof phone_number !== "string"
  ) {
    return res.status(400).json({ error: "Phone number must be text." });
  }

  const wantsPasswordChange =
    new_password !== undefined && new_password !== null && new_password !== "";
  if (
    wantsPasswordChange &&
    (typeof new_password !== "string" || new_password.trim().length < 8)
  ) {
    return res
      .status(400)
      .json({ error: "New password must be at least 8 characters long." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userRes = await client.query(
      `SELECT user_id, full_name, email, phone_number, role, account_status, password_hash
       FROM users
       WHERE user_id = $1
       FOR UPDATE`,
      [userId],
    );

    if (userRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Account not found." });
    }

    const existing = userRes.rows[0];
    if (existing.account_status !== "ACTIVE") {
      await client.query("ROLLBACK");
      return res.status(403).json({
        error:
          "This account has been deactivated. Contact a system administrator.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      current_password,
      existing.password_hash,
    );
    if (!passwordMatches) {
      await client.query("ROLLBACK");
      return res.status(401).json({ error: "Current password is incorrect." });
    }

    const normalizedPhone =
      phone_number === undefined
        ? existing.phone_number
        : phone_number === null || phone_number.trim() === ""
          ? null
          : phone_number.trim();

    if (normalizedPhone && normalizedPhone.length > 30) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ error: "Phone number must be 30 characters or fewer." });
    }

    const changedFields = [];
    if (existing.full_name !== trimmedName) changedFields.push("full_name");
    if ((existing.phone_number ?? null) !== normalizedPhone) {
      changedFields.push("phone_number");
    }
    if (wantsPasswordChange) changedFields.push("password");

    if (changedFields.length === 0) {
      await client.query("ROLLBACK");
      return res.json({
        message: "No changes to save.",
        user: {
          user_id: existing.user_id,
          full_name: existing.full_name,
          email: existing.email,
          phone_number: existing.phone_number,
          role: existing.role,
          account_status: existing.account_status,
        },
      });
    }

    const nextPasswordHash = wantsPasswordChange
      ? await bcrypt.hash(new_password, 10)
      : existing.password_hash;

    const updatedRes = await client.query(
      `UPDATE users
       SET full_name = $1,
           phone_number = $2,
           password_hash = $3,
           updated_at = NOW()
       WHERE user_id = $4
       RETURNING user_id, full_name, email, phone_number, role, account_status, created_at, updated_at`,
      [trimmedName, normalizedPhone, nextPasswordHash, userId],
    );

    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
       VALUES ($1, 'PROFILE_UPDATED', 'USER', $1, $2::jsonb)`,
      [
        userId,
        JSON.stringify({
          updated_fields: changedFields,
          password_changed: wantsPasswordChange,
        }),
      ],
    );

    await client.query("COMMIT");
    return res.json({
      message: "Profile updated successfully.",
      user: updatedRes.rows[0],
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Failed to update profile:", err.message);
    return res.status(500).json({ error: "Unable to update profile." });
  } finally {
    client.release();
  }
});

// POST /api/auth/logout
router.post("/logout", authenticate, async (req, res) => {
  try {
    await pool.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, record_id, details)
       VALUES ($1, 'USER_LOGOUT', 'USER', $1, '{}'::jsonb)`,
      [req.user.user_id],
    );
    return res.json({ message: "Logged out successfully." });
  } catch (err) {
    console.error("Logout audit failed:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

module.exports = router;
