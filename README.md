# CampusOps

Web-based campus maintenance and service management platform (React 18, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL). Includes an automated `EscalationTimer` background worker that polls every 60 seconds for overdue safety-critical requests and preventive maintenance schedules.

## Prerequisites

- Node.js (LTS) and npm
  - Windows PowerShell note: if npm fails with a script-execution error, run: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`
- PostgreSQL with pgAdmin 4 (Stack Builder is not required)
- Git and VS Code

## Local Setup

### 1. Create & Seed the Database

Open pgAdmin 4, connect to your local PostgreSQL server, right-click **Databases → Create → Database…**, and create **`campusops_db`**.

Then run the schema and seed scripts from the repo root:

```bash
psql -U postgres -d campusops_db -f server/src/config/schema.sql
node server/src/config/seed.js
```

### 2. Configure & Run the Back-End (`server/`)

```bash
cd server
npm install
copy .env.example .env
```

Open `server/.env` and replace `YOUR_PASSWORD` with your local postgres password and `JWT_SECRET` with a random string. Then start the API:

```bash
npm run dev
```

Verify at `http://localhost:3000/api/health` → should return `"status": "ok"` and `"database": "connected"`.

### 3. Configure & Run the Front-End (`client/`)

Open a second terminal from the repo root:

```bash
cd client
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser → it will redirect to the **Sign In** page (`/login`).

## Demo Credentials & Role Portals

All seeded accounts use the password **`CampusOps123!`**:

| Role                 | Route          | Name          | Email                       |
| :------------------- | :------------- | :------------ | :-------------------------- |
| System Administrator | `/admin`       | Sara Khalil   | `admin@campusops.edu`       |
| Facility Manager     | `/manager`     | Rami Qasem    | `manager@campusops.edu`     |
| Coordinator          | `/coordinator` | Lina Haddad   | `coordinator@campusops.edu` |
| Technician           | `/technician`  | Omar Al-Zoubi | `technician@campusops.edu`  |
| Requester            | `/requester`   | Tariq Mansour | `requester@campusops.edu`   |

## Team Git Workflow

- Never commit `.env` files, `node_modules/`, or `server/uploads/`.
- Create a branch per task (e.g., `feature/auth`, `feature/requests`).
- Open a Pull Request into `main` with at least one teammate review before merging.
