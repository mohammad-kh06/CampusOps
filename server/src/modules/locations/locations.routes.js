const express = require("express");
const pool = require("../../config/db");
const { authenticate } = require("../../middleware/auth");

const router = express.Router();

// GET /api/locations - active buildings, rooms, and assets for request forms
router.get("/", authenticate, async (req, res) => {
  try {
    const [buildingsRes, roomsRes, assetsRes] = await Promise.all([
      pool.query(
        `SELECT building_id, building_code, building_name
         FROM campus_buildings
         WHERE is_active = TRUE
         ORDER BY building_code ASC`,
      ),
      pool.query(
        `SELECT room_id, building_id, room_number, floor, room_type
         FROM rooms
         WHERE is_active = TRUE
         ORDER BY room_number ASC`,
      ),
      pool.query(
        `SELECT asset_id, room_id, asset_name, category, condition
         FROM assets
         WHERE is_active = TRUE
         ORDER BY asset_name ASC`,
      ),
    ]);

    return res.json({
      buildings: buildingsRes.rows,
      rooms: roomsRes.rows,
      assets: assetsRes.rows,
    });
  } catch (err) {
    console.error("Failed to load locations:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

module.exports = router;
