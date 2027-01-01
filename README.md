# CampusOps

Web-based campus maintenance and service management platform modeled for the **University of Jordan (UJ)** (React 18, TypeScript, Tailwind CSS, Vite, Node.js, Express 5, PostgreSQL 13+). Includes an automated `EscalationTimer` background worker that polls every 60 seconds for overdue safety-critical requests and preventive maintenance schedules.

## Prerequisites

- Node.js (LTS) and npm
  - Windows PowerShell note: if npm fails with a script-execution error, run: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`
- PostgreSQL 13+ (for built-in `gen_random_uuid()`) with pgAdmin 4 (Stack Builder is not required)
- Git and VS Code

## Local Setup

### 1. Create the Database & Apply the Schema

Open pgAdmin 4, connect to your local PostgreSQL server, right-click **Databases → Create → Database…**, and create **`campusops_db`**.

Then apply the schema from the repo root:

```bash
psql -U postgres -d campusops_db -f server/src/config/schema.sql
```

### 2. Configure, Seed & Run the Back-End (`server/`)

```bash
cd server
npm install
copy .env.example .env
```

Open `server/.env` and replace `YOUR_PASSWORD` with your local postgres password and `JWT_SECRET` with a random string.

Then seed the idempotent University of Jordan dataset (you can also run `node server/src/config/seed.js` from the repo root once `server/node_modules` and `server/.env` are set up):

```bash
npm run seed
```

Start the API:

```bash
npm run dev
```

Verify at `http://localhost:3000/api/health` → should return `"status": "ok"` and `"database": "connected"`.

_(For production mode without `nodemon`, use `npm start`.)_

### 3. Configure & Run the Front-End (`client/`)

Open a second terminal from the repo root:

```bash
cd client
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser → it will redirect to the **Sign In** page (`/login`).

## UI & UX Highlights

- **Branded Sign-In (`/login`):** Split-screen layout with a subtle dot-grid backdrop, semantic icon highlights, password visibility toggle, loading spinner, and one-click **Quick Fill** demo account chips.
- **Unified Portal Header:** Shared sticky `PortalHeader` across all five portals with the CampusOps logo tile, blue-to-teal-to-emerald top accent bar, role-specific badge and initials avatar, inline Light/Dark theme toggle, and icon sign-out button.
- **Light & Dark Mode:** Global `ThemeProvider` and `ThemeToggle` with muted dark-mode primary button surfaces (`#115e59`, hover `#0f766e`) to avoid high-glare contrast.
- **Timestamps:** All database timestamps are stored in UTC (`TIMESTAMPTZ`); UI formatting uses `Asia/Amman` (UTC+3).

## Tech Stack

- **Front-End:** React 18, TypeScript, Tailwind CSS, Vite, React Router, Axios, Lucide React
- **Back-End:** Node.js, Express 5, PostgreSQL (`pg`), JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `cors`, `dotenv`, `nodemon`
- **Database:** PostgreSQL 13+

## Database & Seed Overview

The schema defines **19 core entity tables** across four groups:

1. **Users & Roles (6):** `users` plus subtype tables for `requesters`, `facility_coordinators`, `technicians`, `facility_managers`, and `system_administrators`.
2. **Locations & Assets (4):** `campus_buildings`, `rooms`, `assets`, and `maintenance_schedules`.
3. **Requests & Work Orders (5):** `service_requests`, `work_orders`, `task_steps`, `repair_feedback`, and `photo_evidence`.
4. **Inventory, Alerts & Audit (4):** `spare_parts`, `part_usage`, `escalation_alerts`, and `audit_logs`.

Key integrity rules:

- Case-insensitive unique emails (`uq_users_email_lower`).
- At most one active work order per service request (`uq_active_work_order_per_request`).
- Exclusive `{xor}` links on `photo_evidence` and `escalation_alerts` (attached to either a service request or a work order, never both or neither).
- Strictly append-only `audit_logs` enforced by the `trg_audit_logs_immutable` trigger.
- **Deactivate instead of delete:** User accounts switch between `ACTIVE` and `DEACTIVATED` to preserve linked requests, work orders, schedules, and audit records (`ON DELETE RESTRICT`).

Seeded University of Jordan dataset (`server/src/config/seed.js`):

- **Users (10):** 9 active accounts and 1 deactivated account (`@ju.edu.jo`).
- **Buildings (5):** `IT` (King Abdullah II School of IT / KASIT), `ENG` (School of Engineering), `SCI` (School of Science), `MED` (School of Medicine), and `LIB` (Main University Library).
- **Rooms (14) & Assets (13):** Includes 7 KASIT rooms (`001`, `002`, `101`, `204`, `AUD`, `SRV-01`, `ELEV-IT`) and 7 KASIT assets alongside Engineering, Science, Medicine, and Main Library spaces.
- **Spare Parts (8):** Includes 3 low-stock items below `minimum_threshold` (`PART-AC-CAP`, `PART-ELV-RLY`, `PART-PLB-VLV`).
- **Preventive Schedules (3):** 1 upcoming, 1 overdue, and 1 paused.
- **Service Requests (8) & Work Orders (5):** `REQ-2027-0001` through `REQ-2027-0008`, spanning all 7 request statuses (`SUBMITTED`, `REVIEWED`, `ASSIGNED`, `IN_PROGRESS`, `PENDING_VERIFICATION`, `CLOSED`, `REJECTED`) and all 4 urgency levels (`LOW`, `MEDIUM`, `HIGH`, `SAFETY_CRITICAL`), plus task steps, 1 verified 5-star rating, 1 pending purchase approval, 1 cleared alert, and 1 active `EscalationTimer` alert.

## Demo Credentials & Role Portals

All seeded accounts use the password **`CampusOps123!`**:

### Core Quick-Fill Accounts (Login Page Chips)

| Role                 | Route          | Name          | Email                 |
| :------------------- | :------------- | :------------ | :-------------------- |
| System Administrator | `/admin`       | Sara Khalil   | `s.khalil@ju.edu.jo`  |
| Facility Manager     | `/manager`     | Rami Qasem    | `r.qasem@ju.edu.jo`   |
| Coordinator          | `/coordinator` | Lina Haddad   | `l.haddad@ju.edu.jo`  |
| Technician           | `/technician`  | Omar Al-Zoubi | `o.alzoubi@ju.edu.jo` |
| Requester            | `/requester`   | Tariq Mansour | `t.mansour@ju.edu.jo` |

### Additional Seeded Accounts

| Role       | Route         | Name                | Email                   | Details                                                   |
| :--------- | :------------ | :------------------ | :---------------------- | :-------------------------------------------------------- |
| Requester  | `/requester`  | Dr. Nadia Al-Momani | `n.momani@ju.edu.jo`    | School of Engineering (`ACTIVE`)                          |
| Requester  | `/requester`  | Yousef Darwish      | `y.darwish@ju.edu.jo`   | School of Science (`ACTIVE`)                              |
| Requester  | `/requester`  | Bilal Nassar        | `b.nassar@ju.edu.jo`    | Deanship of Student Affairs (`DEACTIVATED`)               |
| Technician | `/technician` | Khaled Abu-Rashed   | `k.aburashed@ju.edu.jo` | Plumbing & Mechanical — School of Engineering (Available) |
| Technician | `/technician` | Dina Al-Fayez       | `d.fayez@ju.edu.jo`     | AV & Lab Equipment — Main Library (Unavailable)           |

## Team Git Workflow

- Never commit `.env` files, `node_modules/`, or `server/uploads/`.
- Create a branch per task (e.g., `feature/auth`, `feature/requests`).
- Open a Pull Request into `main` with at least one teammate review before merging.
