import { useEffect, useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Package,
  RefreshCw,
  ShieldAlert,
  Star,
  Wrench,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ManagerInventoryTab } from "../components/ManagerInventoryTab";
import {
  ManagerAssetsTab,
  ManagerSchedulesTab,
} from "../components/ManagerSchedulesAssetsTab";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import {
  formatAmmanDateTime,
  STATUS_LABELS,
  URGENCY_LABELS,
  URGENCY_STYLES,
} from "../types/requests";
import type { Building, LocationsResponse, Room } from "../types/requests";
import type {
  EscalationAlert,
  MaintenanceSchedule,
  ManagerAsset,
  ManagerReportsResponse,
  ManagerSparePart,
  PurchaseApproval,
} from "../types/manager";

type ManagerTab = "REPORTS" | "INVENTORY" | "ALERTS" | "SCHEDULES" | "ASSETS";

export function ManagerDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [reports, setReports] = useState<ManagerReportsResponse | null>(null);
  const [parts, setParts] = useState<ManagerSparePart[]>([]);
  const [approvals, setApprovals] = useState<PurchaseApproval[]>([]);
  const [alerts, setAlerts] = useState<EscalationAlert[]>([]);
  const [assets, setAssets] = useState<ManagerAsset[]>([]);
  const [schedules, setSchedules] = useState<MaintenanceSchedule[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  const [activeTab, setActiveTab] = useState<ManagerTab>("REPORTS");
  const [showClearedAlerts, setShowClearedAlerts] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clearingAlertId, setClearingAlertId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get<ManagerReportsResponse>("/api/manager/reports"),
      api.get<{ parts: ManagerSparePart[] }>("/api/manager/parts"),
      api.get<{ approvals: PurchaseApproval[] }>(
        "/api/manager/purchase-approvals",
      ),
      api.get<{ alerts: EscalationAlert[] }>(
        "/api/manager/alerts?include_cleared=true",
      ),
      api.get<{ assets: ManagerAsset[] }>("/api/manager/assets"),
      api.get<{ schedules: MaintenanceSchedule[] }>("/api/manager/schedules"),
      api.get<LocationsResponse>("/api/locations"),
    ])
      .then(
        ([
          reportsRes,
          partsRes,
          approvalsRes,
          alertsRes,
          assetsRes,
          schedulesRes,
          locationsRes,
        ]) => {
          if (!active) return;
          setReports(reportsRes.data);
          setParts(partsRes.data.parts);
          setApprovals(approvalsRes.data.approvals);
          setAlerts(alertsRes.data.alerts);
          setAssets(assetsRes.data.assets);
          setSchedules(schedulesRes.data.schedules);
          setBuildings(locationsRes.data.buildings);
          setRooms(locationsRes.data.rooms);
        },
      )
      .catch(() => {
        if (!active) return;
        setError("Unable to load manager dashboard data. Please try again.");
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
      const [
        reportsRes,
        partsRes,
        approvalsRes,
        alertsRes,
        assetsRes,
        schedulesRes,
        locationsRes,
      ] = await Promise.all([
        api.get<ManagerReportsResponse>("/api/manager/reports"),
        api.get<{ parts: ManagerSparePart[] }>("/api/manager/parts"),
        api.get<{ approvals: PurchaseApproval[] }>(
          "/api/manager/purchase-approvals",
        ),
        api.get<{ alerts: EscalationAlert[] }>(
          "/api/manager/alerts?include_cleared=true",
        ),
        api.get<{ assets: ManagerAsset[] }>("/api/manager/assets"),
        api.get<{ schedules: MaintenanceSchedule[] }>("/api/manager/schedules"),
        api.get<LocationsResponse>("/api/locations"),
      ]);
      setReports(reportsRes.data);
      setParts(partsRes.data.parts);
      setApprovals(approvalsRes.data.approvals);
      setAlerts(alertsRes.data.alerts);
      setAssets(assetsRes.data.assets);
      setSchedules(schedulesRes.data.schedules);
      setBuildings(locationsRes.data.buildings);
      setRooms(locationsRes.data.rooms);
    } catch {
      setError("Unable to refresh dashboard data. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleClearAlert(alert: EscalationAlert) {
    setClearingAlertId(alert.alert_id);
    setError("");
    try {
      await api.patch(`/api/manager/alerts/${alert.alert_id}/clear`);
      await refreshAll();
      setNotice("Escalation alert cleared.");
    } catch {
      setError("Unable to clear escalation alert.");
    } finally {
      setClearingAlertId(null);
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

  const activeAlerts = alerts.filter((alert) => !alert.is_cleared);
  const visibleAlerts = showClearedAlerts ? alerts : activeAlerts;
  const summary = reports?.summary;

  const maxStatusCount = Math.max(
    1,
    ...(reports?.requests_by_status.map((item) => item.count) || [1]),
  );
  const maxUrgencyCount = Math.max(
    1,
    ...(reports?.requests_by_urgency.map((item) => item.count) || [1]),
  );
  const maxBuildingCount = Math.max(
    1,
    ...(reports?.requests_by_building.map((item) => item.count) || [1]),
  );
  const maxIssueCount = Math.max(
    1,
    ...(reports?.top_issue_types.map((item) => item.count) || [1]),
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              CampusOps
            </p>
            <h1 className="text-lg font-semibold text-slate-900">
              Facility Manager Portal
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
        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Open Requests
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary?.open_requests ?? "—"}
            </p>
            <p className="text-xs text-slate-500">
              {summary
                ? `${summary.closed_requests} closed · ${summary.total_requests} total`
                : ""}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active Alerts
            </p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                (summary?.active_alerts ?? 0) > 0
                  ? "text-red-700"
                  : "text-slate-900"
              }`}
            >
              {summary?.active_alerts ?? "—"}
            </p>
            <p className="text-xs text-slate-500">
              {summary?.open_critical_requests ?? 0} critical open
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Approvals
            </p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                (summary?.pending_purchase_approvals ?? 0) > 0
                  ? "text-amber-700"
                  : "text-slate-900"
              }`}
            >
              {summary?.pending_purchase_approvals ?? "—"}
            </p>
            <p className="text-xs text-slate-500">Pending purchase</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Low Stock
            </p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                (summary?.low_stock_parts ?? 0) > 0
                  ? "text-amber-700"
                  : "text-emerald-700"
              }`}
            >
              {summary?.low_stock_parts ?? "—"}
            </p>
            <p className="text-xs text-slate-500">At or below min.</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Avg Rating
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-2xl font-semibold text-slate-900">
              {summary && summary.avg_rating !== null
                ? summary.avg_rating.toFixed(1)
                : "—"}
              {summary && summary.avg_rating !== null && (
                <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              )}
            </p>
            <p className="text-xs text-slate-500">
              {summary?.rating_count ?? 0} verified rating(s)
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Avg Resolution
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary && summary.avg_resolution_hours !== null
                ? `${summary.avg_resolution_hours.toFixed(1)}h`
                : "—"}
            </p>
            <p className="text-xs text-slate-500">
              {summary?.overdue_schedules ?? 0} overdue sched.
            </p>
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

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("REPORTS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "REPORTS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              Overview & Reports
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("INVENTORY")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "INVENTORY"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Package className="h-4 w-4" />
              Inventory & Approvals
              {approvals.length > 0 && (
                <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-semibold text-white">
                  {approvals.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("ALERTS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "ALERTS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              Alerts
              {activeAlerts.length > 0 && (
                <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">
                  {activeAlerts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("SCHEDULES")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "SCHEDULES"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <CalendarClock className="h-4 w-4" />
              Schedules ({schedules.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("ASSETS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "ASSETS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Building2 className="h-4 w-4" />
              Assets ({assets.length})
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
            Loading manager dashboard...
          </div>
        ) : activeTab === "REPORTS" && reports ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">
                  Requests by Status
                </h2>
                <div className="space-y-3">
                  {reports.requests_by_status.length === 0 ? (
                    <p className="text-sm text-slate-500">No requests yet.</p>
                  ) : (
                    reports.requests_by_status.map((row) => (
                      <div key={row.status} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {STATUS_LABELS[row.status]}
                          </span>
                          <span className="text-slate-600">{row.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100">
                          <div
                            className="h-2 rounded-full bg-slate-800"
                            style={{
                              width: `${Math.round((row.count / maxStatusCount) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">
                  Requests by Urgency
                </h2>
                <div className="space-y-3">
                  {reports.requests_by_urgency.length === 0 ? (
                    <p className="text-sm text-slate-500">No requests yet.</p>
                  ) : (
                    reports.requests_by_urgency.map((row) => (
                      <div key={row.urgency_level} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {URGENCY_LABELS[row.urgency_level]}
                          </span>
                          <span className="text-slate-600">{row.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100">
                          <div
                            className={`h-2 rounded-full ${
                              row.urgency_level === "SAFETY_CRITICAL"
                                ? "bg-red-600"
                                : row.urgency_level === "HIGH"
                                  ? "bg-amber-500"
                                  : row.urgency_level === "MEDIUM"
                                    ? "bg-blue-600"
                                    : "bg-slate-400"
                            }`}
                            style={{
                              width: `${Math.round((row.count / maxUrgencyCount) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">
                  Requests by Building
                </h2>
                <div className="space-y-3">
                  {reports.requests_by_building.map((row) => (
                    <div key={row.building_code} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {row.building_code} — {row.building_name}
                        </span>
                        <span className="text-slate-600">{row.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100">
                        <div
                          className="h-2 rounded-full bg-sky-600"
                          style={{
                            width: `${row.count === 0 ? 0 : Math.round((row.count / maxBuildingCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">
                  Top Issue Types
                </h2>
                <div className="space-y-3">
                  {reports.top_issue_types.length === 0 ? (
                    <p className="text-sm text-slate-500">No requests yet.</p>
                  ) : (
                    reports.top_issue_types.map((row) => (
                      <div key={row.issue_type} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {row.issue_type}
                          </span>
                          <span className="text-slate-600">{row.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100">
                          <div
                            className="h-2 rounded-full bg-indigo-600"
                            style={{
                              width: `${Math.round((row.count / maxIssueCount) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
                <Wrench className="h-4 w-4 text-slate-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Technician Performance
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Technician</th>
                      <th className="px-4 py-3">Skill</th>
                      <th className="px-4 py-3">Active Jobs</th>
                      <th className="px-4 py-3">Pending Verification</th>
                      <th className="px-4 py-3">Closed</th>
                      <th className="px-4 py-3">Avg Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reports.technician_performance.map((tech) => (
                      <tr key={tech.user_id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {tech.full_name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {tech.skill}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {tech.active_jobs}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {tech.pending_verification}
                        </td>
                        <td className="px-4 py-3 font-medium text-emerald-700">
                          {tech.closed_jobs}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {tech.avg_rating !== null
                            ? `${tech.avg_rating.toFixed(1)}/5`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : activeTab === "INVENTORY" ? (
          <ManagerInventoryTab
            parts={parts}
            approvals={approvals}
            onRefresh={refreshAll}
            onNotice={setNotice}
          />
        ) : activeTab === "ALERTS" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Escalation Alerts ({visibleAlerts.length})
                </h2>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={showClearedAlerts}
                  onChange={(e) => setShowClearedAlerts(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Show cleared alerts
              </label>
            </div>

            {visibleAlerts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                {showClearedAlerts
                  ? "No alerts recorded."
                  : "All escalation alerts are cleared."}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleAlerts.map((alert) => (
                  <div
                    key={alert.alert_id}
                    className={`flex flex-wrap items-start justify-between gap-4 rounded-lg border p-4 ${
                      alert.is_cleared
                        ? "border-slate-200 bg-slate-50"
                        : "border-red-200 bg-red-50/40"
                    }`}
                  >
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${URGENCY_STYLES[alert.severity]}`}
                        >
                          {URGENCY_LABELS[alert.severity]}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {alert.work_order_code || alert.request_code || "—"}
                        </span>
                        {alert.is_cleared && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Cleared
                          </span>
                        )}
                      </div>
                      <p className="text-slate-800">{alert.reason}</p>
                      <p className="text-xs text-slate-500">
                        Raised {formatAmmanDateTime(alert.created_at)}
                        {alert.cleared_at
                          ? ` · Cleared ${formatAmmanDateTime(alert.cleared_at)}`
                          : ""}
                      </p>
                    </div>

                    {!alert.is_cleared && (
                      <button
                        type="button"
                        disabled={clearingAlertId !== null}
                        onClick={() => handleClearAlert(alert)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {clearingAlertId === alert.alert_id
                          ? "Clearing..."
                          : "Clear Alert"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : activeTab === "SCHEDULES" ? (
          <ManagerSchedulesTab
            schedules={schedules}
            assets={assets}
            onRefresh={refreshAll}
            onNotice={setNotice}
          />
        ) : (
          <ManagerAssetsTab
            assets={assets}
            buildings={buildings}
            rooms={rooms}
            onRefresh={refreshAll}
            onNotice={setNotice}
          />
        )}
      </main>
    </div>
  );
}
