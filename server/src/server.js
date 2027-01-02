require("dotenv").config();
const express = require("express");
const cors = require("cors");
const pool = require("./config/db");
const authRoutes = require("./modules/auth/auth.routes");
const locationsRoutes = require("./modules/locations/locations.routes");
const requestsRoutes = require("./modules/requests/requests.routes");
const workOrdersRoutes = require("./modules/work-orders/workOrders.routes");
const managerRoutes = require("./modules/manager/manager.routes");
const adminRoutes = require("./modules/admin/admin.routes");
const photosRoutes = require("./modules/photos/photos.routes");
const { startEscalationTimer } = require("./jobs/escalationTimer");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/locations", locationsRoutes);
app.use("/api/requests", requestsRoutes);
app.use("/api/work-orders", workOrdersRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/photos", photosRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "CampusOps API is running. Visit /api/health for status.",
  });
});

// Health check (also verifies PostgreSQL connectivity without exposing secrets)
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW() AS db_time");
    res.json({
      status: "ok",
      database: "connected",
      dbTimeUtc: result.rows[0].db_time,
    });
  } catch (err) {
    console.error("Health check failed:", err.message);
    res.status(500).json({ status: "error", database: "disconnected" });
  }
});

app.listen(PORT, () => {
  console.log(`CampusOps API running on http://localhost:${PORT}`);
  startEscalationTimer();
});
