import { useEffect, useState } from "react";
import { ClipboardCheck, Package, RefreshCw, Wrench, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { WorkOrderExecutionPanel } from "../components/WorkOrderExecutionPanel";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import {
  formatAmmanDateTime,
  URGENCY_LABELS,
  URGENCY_STYLES,
} from "../types/requests";
import type {
  SparePart,
  TechnicianDashboardResponse,
  TechnicianProfile,
  TechnicianWorkOrder,
} from "../types/technician";
import {
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_STYLES,
} from "../types/workOrders";
import type { WorkOrderStatus } from "../types/workOrders";

type ActiveTab = "WORK_ORDERS" | "INVENTORY";

const STATUS_FILTERS: WorkOrderStatus[] = [
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
];

export function TechnicianDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<TechnicianProfile | null>(null);
  const [workOrders, setWorkOrders] = useState<TechnicianWorkOrder[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("WORK_ORDERS");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingAvailability, setUpdatingAvailability] = useState(false);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get<TechnicianDashboardResponse>("/api/work-orders/mine"),
      api.get<{ parts: SparePart[] }>("/api/work-orders/spare-parts"),
    ])
      .then(([mineRes, partsRes]) => {
        if (!active) return;
        setProfile(mineRes.data.profile);
        setWorkOrders(mineRes.data.work_orders);
        setSpareParts(partsRes.data.parts);
      })
      .catch(() => {
        if (!active) return;
        setError("Unable to load your assigned work orders. Please try again.");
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
      const [mineRes, partsRes] = await Promise.all([
        api.get<TechnicianDashboardResponse>("/api/work-orders/mine"),
        api.get<{ parts: SparePart[] }>("/api/work-orders/spare-parts"),
      ]);
      setProfile(mineRes.data.profile);
      setWorkOrders(mineRes.data.work_orders);
      setSpareParts(partsRes.data.parts);
    } catch {
      setError("Unable to refresh work orders. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleToggleAvailability() {
    if (!profile) return;
    setUpdatingAvailability(true);
    setError("");

    try {
      const res = await api.patch<{ profile: TechnicianProfile }>(
        "/api/work-orders/availability",
        { availability: !profile.availability },
      );
      setProfile(res.data.profile);
    } catch {
      setError("Unable to update availability status. Please try again.");
    } finally {
      setUpdatingAvailability(false);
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

  const assignedCount = workOrders.filter(
    (wo) => wo.status === "ASSIGNED",
  ).length;
  const inProgressCount = workOrders.filter(
    (wo) => wo.status === "IN_PROGRESS",
  ).length;
  const pendingCount = workOrders.filter(
    (wo) => wo.status === "PENDING_VERIFICATION",
  ).length;
  const closedCount = workOrders.filter((wo) => wo.status === "CLOSED").length;

  const visibleWorkOrders =
    statusFilter === "ALL"
      ? workOrders
      : workOrders.filter((wo) => wo.status === statusFilter);

  const selectedWorkOrder =
    visibleWorkOrders.find((wo) => wo.work_order_id === selectedWoId) ||
    visibleWorkOrders[0] ||
    null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              CampusOps
            </p>
            <h1 className="text-lg font-semibold text-slate-900">
              Technician Portal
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
        {profile && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <div>
                <span className="text-slate-500">Specialty: </span>
                <span className="font-medium text-slate-900">
                  {profile.skill}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Location: </span>
                <span className="font-medium text-slate-900">
                  {profile.current_location || "Not set"}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={updatingAvailability}
              onClick={handleToggleAvailability}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium ring-1 ring-inset disabled:opacity-60 ${
                profile.availability
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200 hover:bg-emerald-100"
                  : "bg-slate-100 text-slate-700 ring-slate-300 hover:bg-slate-200"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  profile.availability ? "bg-emerald-600" : "bg-slate-500"
                }`}
              />
              {updatingAvailability
                ? "Updating..."
                : profile.availability
                  ? "Available (click to switch)"
                  : "Unavailable (click to switch)"}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Assigned
            </p>
            <p className="mt-1 text-2xl font-semibold text-sky-700">
              {assignedCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              In Progress
            </p>
            <p className="mt-1 text-2xl font-semibold text-amber-700">
              {inProgressCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Pending Verification
            </p>
            <p className="mt-1 text-2xl font-semibold text-purple-700">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Closed
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-700">
              {closedCount}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="text-red-700 hover:text-red-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("WORK_ORDERS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "WORK_ORDERS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Wrench className="h-4 w-4" />
              My Work Orders ({workOrders.length})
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
              Spare Parts Inventory ({spareParts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "WORK_ORDERS" && (
              <select
                aria-label="Filter work orders by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
              >
                <option value="ALL">All statuses</option>
                {STATUS_FILTERS.map((status) => (
                  <option key={status} value={status}>
                    {WORK_ORDER_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            )}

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
        </div>

        {activeTab === "WORK_ORDERS" && (
          <>
            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                Loading your work orders...
              </div>
            ) : visibleWorkOrders.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                {workOrders.length === 0
                  ? "No work orders are currently assigned to you."
                  : "No work orders match the selected status filter."}
              </div>
            ) : (
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-4">
                  {visibleWorkOrders.map((wo) => {
                    const isSelected =
                      selectedWorkOrder?.work_order_id === wo.work_order_id;
                    const doneSteps = wo.task_steps.filter(
                      (step) => step.completion_status,
                    ).length;

                    return (
                      <button
                        key={wo.work_order_id}
                        type="button"
                        onClick={() => setSelectedWoId(wo.work_order_id)}
                        className={`w-full rounded-xl border p-4 text-left shadow-sm transition ${
                          isSelected
                            ? "border-slate-900 bg-white ring-1 ring-slate-900"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900">
                            {wo.work_order_code}
                          </p>
                          <span
                            className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${URGENCY_STYLES[wo.urgency_level]}`}
                          >
                            {URGENCY_LABELS[wo.urgency_level]}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-800">
                          {wo.issue_type}
                        </p>
                        <p className="text-xs text-slate-600">
                          {wo.building_code} - Room {wo.room_number}
                          {wo.asset_name ? ` · ${wo.asset_name}` : ""}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${WORK_ORDER_STATUS_STYLES[wo.status]}`}
                          >
                            {WORK_ORDER_STATUS_LABELS[wo.status]}
                          </span>
                          <span className="inline-flex items-center gap-3 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              {doneSteps}/{wo.task_steps.length}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Package className="h-3.5 w-3.5" />
                              {wo.part_usage.length}
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="lg:col-span-8">
                  {selectedWorkOrder && (
                    <WorkOrderExecutionPanel
                      key={selectedWorkOrder.work_order_id}
                      workOrder={selectedWorkOrder}
                      spareParts={spareParts}
                      onRefresh={refreshAll}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === "INVENTORY" && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Loading inventory...
              </div>
            ) : spareParts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No spare parts registered.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Part</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">In Stock</th>
                      <th className="px-4 py-3">Min. Threshold</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Updated (Amman)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {spareParts.map((part) => {
                      const isOut = part.quantity_in_stock === 0;
                      const isLow =
                        part.quantity_in_stock <= part.minimum_threshold;
                      return (
                        <tr key={part.part_id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {part.part_name}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {part.part_code || "—"}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {part.quantity_in_stock}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {part.minimum_threshold}
                          </td>
                          <td className="px-4 py-3">
                            {isOut ? (
                              <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                                Out of stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                Low stock
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                In stock
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                            {formatAmmanDateTime(part.updated_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
