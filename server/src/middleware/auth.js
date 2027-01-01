const jwt = require("jsonwebtoken");
const pool = require("../config/db");

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication required." });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is missing from server/.env");
      return res
        .status(500)
        .json({ error: "Server authentication is misconfigured." });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    const result = await pool.query(
      `SELECT user_id, full_name, email, phone_number, role, account_status
       FROM users
       WHERE user_id = $1`,
      [payload.sub],
    );

    if (
      result.rows.length === 0 ||
      result.rows[0].account_status !== "ACTIVE"
    ) {
      return res
        .status(401)
        .json({ error: "Account is inactive or no longer valid." });
    }

    req.user = result.rows[0];
    return next();
  } catch (err) {
    if (err.name === "TokenExpiredError" || err.name === "JsonWebTokenError") {
      return res.status(401).json({ error: "Invalid or expired token." });
    }
    console.error("Auth middleware error:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ error: "You do not have permission to perform this action." });
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
