import { useEffect, useState } from "react";
import { RefreshCw, ScrollText, Users, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AdminAuditLogsTab } from "../components/AdminAuditLogsTab";
import { AdminUsersTab } from "../components/AdminUsersTab";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import type { AdminSummaryResponse, AdminUser } from "../types/admin";

type AdminTab = "USERS" | "AUDIT_LOGS";

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);

  const [activeTab, setActiveTab] = useState<AdminTab>("USERS");
  const [auditRefreshSignal, setAuditRefreshSignal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get<AdminSummaryResponse>("/api/admin/summary"),
      api.get<{ users: AdminUser[] }>("/api/admin/users"),
    ])
      .then(([summaryRes, usersRes]) => {
        if (!active) return;
        setSummary(summaryRes.data);
        setUsers(usersRes.data.users);
      })
      .catch(() => {
        if (!active) return;
        setError("Unable to load administration dashboard. Please try again.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function refreshAll() {
    setRefreshing(true);
    setError("");
    try {
      const [summaryRes, usersRes] = await Promise.all([
        api.get<AdminSummaryResponse>("/api/admin/summary"),
        api.get<{ users: AdminUser[] }>("/api/admin/users"),
      ]);
      setSummary(summaryRes.data);
      setUsers(usersRes.data.users);
      setAuditRefreshSignal((prev) => prev + 1);
    } catch {
      setError("Unable to refresh administration data. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    await logout();
    navigate("/login", { replace: true });
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              CampusOps
            </p>
            <h1 className="text-lg font-semibold text-slate-900">
              System Administration Portal
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-900">
                {user.full_name}
              </p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Users
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary?.total_users ?? "—"}
            </p>
            <p className="text-xs text-slate-500">All CampusOps roles</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-700">
              {summary?.active_users ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Enabled accounts</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Deactivated
            </p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                (summary?.deactivated_users ?? 0) > 0
                  ? "text-red-700"
                  : "text-slate-900"
              }`}
            >
              {summary?.deactivated_users ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Sign-in blocked</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Audit Events
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary?.total_audit_logs ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Total recorded</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Last 24 Hours
            </p>
            <p className="mt-1 text-2xl font-semibold text-sky-700">
              {summary?.logs_last_24h ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Recent events</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              System Events
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary?.system_logs ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Automated logs</p>
          </div>
        </div>

        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={refreshAll}
              className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("USERS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "USERS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Users className="h-4 w-4" />
              User Management ({users.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("AUDIT_LOGS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "AUDIT_LOGS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ScrollText className="h-4 w-4" />
              Audit Logs ({summary?.total_audit_logs ?? 0})
            </button>
          </div>

          <button
            type="button"
            onClick={refreshAll}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
            Loading administration dashboard...
          </div>
        ) : activeTab === "USERS" ? (
          <AdminUsersTab
            users={users}
            roleBreakdown={summary?.by_role ?? []}
            currentUserId={user.user_id}
            onRefresh={refreshAll}
            onNotice={setNotice}
          />
        ) : (
          <AdminAuditLogsTab refreshSignal={auditRefreshSignal} />
        )}
      </main>
    </div>
  );
}
