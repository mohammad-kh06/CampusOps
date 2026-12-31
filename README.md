# CampusOps

Web-based campus maintenance and service management platform (React 18, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL).

## Prerequisites

- **Node.js** (LTS) and `npm`
  - _Windows PowerShell note:_ if `npm` fails with a script-execution error, run:
    ```powershell
    Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
    ```
- **PostgreSQL** with **pgAdmin 4** (Stack Builder is not required)
- **Git** and **VS Code**

## Local Setup

### 1. Create the Database

Open **pgAdmin 4**, connect to your local PostgreSQL server, right-click **Databases → Create → Database…**, and create **`campusops_db`**.

### 2. Configure & Run the Back-End (`server/`)

```powershell
cd server
npm install
copy .env.example .env
```

Open `server/.env` and replace `YOUR_PASSWORD` with your local `postgres` password and `JWT_SECRET` with a random string. Then start the API:

```powershell
npm run dev
```

Verify at `http://localhost:3000/api/health` → should return `"status": "ok"` and `"database": "connected"`.

### 3. Configure & Run the Front-End (`client/`)

Open a **second terminal** from the repo root:

```powershell
cd client
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser → should show **`API: ok | DB: connected`**.

## Team Git Workflow

- Never commit `.env` files, `node_modules/`, or `server/uploads/`.
- Create a branch per task (e.g., `feature/auth`, `feature/requests`).
- Open a Pull Request into `main` with at least one teammate review before merging.
