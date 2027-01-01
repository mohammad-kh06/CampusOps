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
