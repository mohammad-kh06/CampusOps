-- CampusOps PostgreSQL Schema (19 Core Entity Tables - Figure 14 / Section 3.6)
-- Requires PostgreSQL 13+ (for built-in gen_random_uuid()).
-- All timestamps store UTC (TIMESTAMPTZ); UI displays Asia/Amman (UTC+3).

BEGIN;

-- =====================================================================
-- 1. USERS & ROLES (6 tables)
-- =====================================================================

CREATE TABLE IF NOT EXISTS users (
  user_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name      VARCHAR(120) NOT NULL,
  email          VARCHAR(150) NOT NULL UNIQUE,
  phone_number   VARCHAR(30),
  password_hash  TEXT NOT NULL,
  role           VARCHAR(20) NOT NULL
    CHECK (role IN ('REQUESTER', 'COORDINATOR', 'TECHNICIAN', 'MANAGER', 'ADMIN')),
  account_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (account_status IN ('ACTIVE', 'DEACTIVATED')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate accounts that differ only by letter case
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
  ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS requesters (
  user_id               UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  department_or_faculty VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS facility_coordinators (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS technicians (
  user_id          UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  skill            VARCHAR(100) NOT NULL,
  current_location VARCHAR(120),
  availability     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS facility_managers (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS system_administrators (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE
);

-- =====================================================================
-- 2. LOCATIONS & ASSETS (4 tables)
-- =====================================================================

CREATE TABLE IF NOT EXISTS campus_buildings (
  building_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  building_code VARCHAR(30) NOT NULL UNIQUE,
  building_name VARCHAR(150) NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS rooms (
  room_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id UUID NOT NULL REFERENCES campus_buildings(building_id) ON DELETE RESTRICT,
  room_number VARCHAR(40) NOT NULL,
  floor       VARCHAR(20),
  room_type   VARCHAR(60) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (building_id, room_number)
);

CREATE TABLE IF NOT EXISTS assets (
  asset_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id         UUID NOT NULL REFERENCES rooms(room_id) ON DELETE RESTRICT,
  asset_name      VARCHAR(150) NOT NULL,
  category        VARCHAR(80) NOT NULL,
  condition       VARCHAR(40) NOT NULL DEFAULT 'GOOD',
  warranty_expiry DATE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS maintenance_schedules (
  schedule_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id          UUID NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
  created_by        UUID NOT NULL REFERENCES facility_managers(user_id) ON DELETE RESTRICT,
  frequency         VARCHAR(40) NOT NULL,
  next_checkup_date DATE NOT NULL,
  notes             TEXT,
  is_paused         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================================
-- 3. REQUESTS & WORK ORDERS (5 tables)
-- =====================================================================

CREATE TABLE IF NOT EXISTS service_requests (
  request_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code      VARCHAR(30) NOT NULL UNIQUE,
  requester_id      UUID NOT NULL REFERENCES requesters(user_id) ON DELETE RESTRICT,
  reviewed_by       UUID REFERENCES facility_coordinators(user_id) ON DELETE RESTRICT,
  room_id           UUID NOT NULL REFERENCES rooms(room_id) ON DELETE RESTRICT,
  asset_id          UUID REFERENCES assets(asset_id) ON DELETE SET NULL,
  issue_type        VARCHAR(80) NOT NULL,
  description       TEXT NOT NULL,
  preferred_contact VARCHAR(120) NOT NULL,
  urgency_level     VARCHAR(20) NOT NULL
    CHECK (urgency_level IN ('LOW', 'MEDIUM', 'HIGH', 'SAFETY_CRITICAL')),
  status            VARCHAR(25) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN (
      'SUBMITTED',
      'REVIEWED',
      'ASSIGNED',
      'IN_PROGRESS',
      'PENDING_VERIFICATION',
      'CLOSED',
      'REJECTED'
    )),
  rejection_reason  TEXT,
  submitted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status <> 'REJECTED' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0))
);

CREATE TABLE IF NOT EXISTS work_orders (
  work_order_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_code VARCHAR(30) NOT NULL UNIQUE,
  request_id      UUID NOT NULL REFERENCES service_requests(request_id) ON DELETE RESTRICT,
  coordinator_id  UUID NOT NULL REFERENCES facility_coordinators(user_id) ON DELETE RESTRICT,
  technician_id   UUID REFERENCES technicians(user_id) ON DELETE RESTRICT,
  urgency_level   VARCHAR(20) NOT NULL
    CHECK (urgency_level IN ('LOW', 'MEDIUM', 'HIGH', 'SAFETY_CRITICAL')),
  status          VARCHAR(25) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN (
      'OPEN',
      'ASSIGNED',
      'IN_PROGRESS',
      'PENDING_VERIFICATION',
      'CLOSED',
      'CANCELLED'
    )),
  due_date        TIMESTAMPTZ,
  repair_notes    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ
);

-- Enforce at most ONE active WorkOrder per ServiceRequest (NFR-09)
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_work_order_per_request
  ON work_orders (request_id)
  WHERE status NOT IN ('CLOSED', 'CANCELLED');

CREATE TABLE IF NOT EXISTS task_steps (
  step_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id     UUID NOT NULL REFERENCES work_orders(work_order_id) ON DELETE CASCADE,
  step_type         VARCHAR(40) NOT NULL
    CHECK (step_type IN (
      'INSPECTION',
      'PART_APPROVAL',
      'REQUESTER_CONFIRMATION',
      'SAFETY_CHECK',
      'OTHER'
    )),
  completion_status BOOLEAN NOT NULL DEFAULT FALSE,
  notes             TEXT,
  completed_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS repair_feedback (
  feedback_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id   UUID NOT NULL UNIQUE REFERENCES service_requests(request_id) ON DELETE CASCADE,
  confirmed    BOOLEAN NOT NULL,
  rating       SMALLINT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comment      TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (confirmed = TRUE OR (comment IS NOT NULL AND length(trim(comment)) > 0))
);

CREATE TABLE IF NOT EXISTS photo_evidence (
  photo_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      UUID REFERENCES service_requests(request_id) ON DELETE CASCADE,
  work_order_id   UUID REFERENCES work_orders(work_order_id) ON DELETE CASCADE,
  stage           VARCHAR(25) NOT NULL
    CHECK (stage IN ('ISSUE_REPORT', 'COMPLETION_PROOF')),
  storage_key     TEXT NOT NULL,
  mime_type       VARCHAR(30) NOT NULL
    CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes INT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  caption         VARCHAR(250),
  captured_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Exclusive {xor}: link to either ServiceRequest OR WorkOrder, never both or neither
  CHECK ((request_id IS NOT NULL) <> (work_order_id IS NOT NULL))
);

-- =====================================================================
-- 4. INVENTORY, ALERTS & AUDIT (4 tables)
-- =====================================================================

CREATE TABLE IF NOT EXISTS spare_parts (
  part_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  part_code         VARCHAR(40) UNIQUE,
  part_name         VARCHAR(150) NOT NULL,
  quantity_in_stock INT NOT NULL DEFAULT 0 CHECK (quantity_in_stock >= 0),
  minimum_threshold INT NOT NULL DEFAULT 5 CHECK (minimum_threshold >= 0),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS part_usage (
  usage_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id           UUID NOT NULL REFERENCES work_orders(work_order_id) ON DELETE CASCADE,
  part_id                 UUID NOT NULL REFERENCES spare_parts(part_id) ON DELETE RESTRICT,
  quantity_reserved       INT NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  quantity_used           INT NOT NULL DEFAULT 0 CHECK (quantity_used >= 0),
  needs_purchase_approval BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (work_order_id, part_id)
);

CREATE TABLE IF NOT EXISTS escalation_alerts (
  alert_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    UUID REFERENCES service_requests(request_id) ON DELETE CASCADE,
  work_order_id UUID REFERENCES work_orders(work_order_id) ON DELETE CASCADE,
  reason        TEXT NOT NULL,
  severity      VARCHAR(20) NOT NULL
    CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'SAFETY_CRITICAL')),
  is_cleared    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cleared_at    TIMESTAMPTZ,
  -- Exclusive {xor}: link to either ServiceRequest OR WorkOrder, never both or neither
  CHECK ((request_id IS NOT NULL) <> (work_order_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES users(user_id) ON DELETE RESTRICT, -- NULL allowed for automated EscalationTimer
  action      VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  record_id   UUID NOT NULL,
  details     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce strictly append-only audit logs (NFR-19)
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_modification();

-- =====================================================================
-- 5. PERFORMANCE INDEXES (NFR-05, NFR-36)
-- =====================================================================

CREATE INDEX IF NOT EXISTS idx_rooms_building          ON rooms (building_id);
CREATE INDEX IF NOT EXISTS idx_assets_room             ON assets (room_id);
CREATE INDEX IF NOT EXISTS idx_schedules_next_date     ON maintenance_schedules (next_checkup_date) WHERE is_paused = FALSE;
CREATE INDEX IF NOT EXISTS idx_requests_status         ON service_requests (status);
CREATE INDEX IF NOT EXISTS idx_requests_urgency        ON service_requests (urgency_level);
CREATE INDEX IF NOT EXISTS idx_requests_room           ON service_requests (room_id);
CREATE INDEX IF NOT EXISTS idx_requests_asset          ON service_requests (asset_id);
CREATE INDEX IF NOT EXISTS idx_requests_requester      ON service_requests (requester_id);
CREATE INDEX IF NOT EXISTS idx_requests_submitted_at   ON service_requests (submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_orders_status      ON work_orders (status);
CREATE INDEX IF NOT EXISTS idx_work_orders_urgency     ON work_orders (urgency_level);
CREATE INDEX IF NOT EXISTS idx_work_orders_technician  ON work_orders (technician_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_due_date    ON work_orders (due_date) WHERE status NOT IN ('CLOSED', 'CANCELLED');
CREATE INDEX IF NOT EXISTS idx_alerts_active           ON escalation_alerts (is_cleared, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record       ON audit_logs (entity_type, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor        ON audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at   ON audit_logs (created_at DESC);

COMMIT;