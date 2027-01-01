# CampusOps — Campus Maintenance & Work-Order Management System

CampusOps is a full-stack web platform for managing university campus facility maintenance requests, work orders, technician execution, spare-parts inventory, preventive maintenance schedules, automated escalations, and audit logging.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Axios, Lucide Icons
- **Backend:** Node.js, Express.js, JWT Authentication, bcryptjs
- **Database:** PostgreSQL (19-table relational schema with role subtype tables and `audit_logs`)
- **Background Worker:** `EscalationTimer` (polls every 60s for overdue safety-critical requests and preventive schedules)

## Role Portals

- **Requester (`/requester`):** Submit service requests, track status, verify completed repairs, rate technicians, or reopen issues.
- **Coordinator (`/coordinator`):** Review/reject incoming requests, create work orders, manage alerts, and assign technicians.
- **Technician (`/technician`):** Execute assigned work orders, update task steps, and reserve/log spare parts.
- **Facility Manager (`/manager`):** View KPI reports and charts, approve/reject spare-part purchase requests, manage inventory, clear escalation alerts, and oversee preventive maintenance schedules and campus assets.
- **System Administrator (`/admin`):** Manage user accounts and role subtype records, deactivate/reactivate accounts, and inspect filterable read-only `audit_logs` (including automated `System (Automated)` events).

## Setup & Local Development

### 1. Prerequisites

- Node.js (v18+ recommended)
- PostgreSQL (running locally)

### 2. Database Setup

Create a PostgreSQL database (e.g., `campusops`), then run the schema and seed scripts from `server/`:

```bash
psql -U postgres -d campusops -f server/src/config/schema.sql
node server/src/config/seed.js
```
