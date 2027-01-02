import { Fragment, useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  UserPlus,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { CoordinatorActionModal } from "../components/CoordinatorActionModal";
import { PhotoGallery } from "../components/PhotoGallery";
import { PortalHeader } from "../components/PortalHeader";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import {
  formatAmmanDateTime,
  STATUS_LABELS,
  STATUS_STYLES,
  URGENCY_LABELS,
  URGENCY_STYLES,
} from "../types/requests";
import type { RequestStatus, UrgencyLevel } from "../types/requests";
import {
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_STYLES,
} from "../types/workOrders";
import type {
  CoordinatorRequest,
  EscalationAlert,
  ModalAction,
  Technician,
  WorkOrder,
  WorkOrderStatus,
} from "../types/workOrders";

type ActiveTab = "REQUESTS" | "WORK_ORDERS" | "TECHNICIANS";

const REQUEST_STATUS_FILTERS: RequestStatus[] = [
  "SUBMITTED",
  "REVIEWED",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "REJECTED",
];

const URGENCY_FILTERS: UrgencyLevel[] = [
  "SAFETY_CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
];

const WO_STATUS_FILTERS: WorkOrderStatus[] = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "CANCELLED",
];

export function CoordinatorDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [requests, setRequests] = useState<CoordinatorRequest[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [alerts, setAlerts] = useState<EscalationAlert[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("REQUESTS");
  const [requestStatusFilter, setRequestStatusFilter] = useState<string>("ALL");
  const [urgencyFilter, setUrgencyFilter] = useState<string>("ALL");
  const [woStatusFilter, setWoStatusFilter] = useState<string>("ALL");
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(
    null,
  );
  const [expandedWorkOrderId, setExpandedWorkOrderId] = useState<string | null>(
    null,
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [modalAction, setModalAction] = useState<ModalAction | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get<{ requests: CoordinatorRequest[] }>("/api/requests"),
      api.get<{ work_orders: WorkOrder[] }>("/api/work-orders"),
      api.get<{ technicians: Technician[] }>("/api/work-orders/technicians"),
      api.get<{ alerts: EscalationAlert[] }>("/api/work-orders/alerts"),
    ])
      .then(([reqRes, woRes, techRes, alertRes]) => {
        if (!active) return;
        setRequests(reqRes.data.requests);
        setWorkOrders(woRes.data.work_orders);
        setTechnicians(techRes.data.technicians);
        setAlerts(alertRes.data.alerts);
      })
      .catch(() => {
        if (!active) return;
        setError("Unable to load coordinator data. Please try again.");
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
      const [reqRes, woRes, techRes, alertRes] = await Promise.all([
        api.get<{ requests: CoordinatorRequest[] }>("/api/requests"),
        api.get<{ work_orders: WorkOrder[] }>("/api/work-orders"),
        api.get<{ technicians: Technician[] }>("/api/work-orders/technicians"),
        api.get<{ alerts: EscalationAlert[] }>("/api/work-orders/alerts"),
      ]);
      setRequests(reqRes.data.requests);
      setWorkOrders(woRes.data.work_orders);
      setTechnicians(techRes.data.technicians);
      setAlerts(alertRes.data.alerts);
    } catch {
      setError("Unable to refresh coordinator data. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleModalSuccess(message: string) {
    setModalAction(null);
    setSuccessMessage(message);
    await refreshAll();
  }

  async function handleLogout() {
    setSigningOut(true);
    await logout();
    navigate("/login", { replace: true });
  }

  if (!user) {
    return null;
  }

  const awaitingActionCount = requests.filter((req) =>
    ["SUBMITTED", "REVIEWED"].includes(req.status),
  ).length;

  const activeWoCount = workOrders.filter(
    (wo) => wo.status !== "CLOSED" && wo.status !== "CANCELLED",
  ).length;

  const visibleRequests = requests.filter((req) => {
    const matchesStatus =
      requestStatusFilter === "ALL" || req.status === requestStatusFilter;
    const matchesUrgency =
      urgencyFilter === "ALL" || req.urgency_level === urgencyFilter;
    return matchesStatus && matchesUrgency;
  });

  const visibleWorkOrders =
    woStatusFilter === "ALL"
      ? workOrders
      : workOrders.filter((wo) => wo.status === woStatusFilter);

  const modalKey = modalAction
    ? modalAction.type === "ASSIGN"
      ? `ASSIGN-${modalAction.workOrder.work_order_id}`
      : `${modalAction.type}-${modalAction.request.request_id}`
    : "";

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader
        title="Coordinator Portal"
        variant="coordinator"
        userName={user.full_name}
        userEmail={user.email}
        signingOut={signingOut}
        onLogout={handleLogout}
        maxWidthClass="max-w-7xl"
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Requests
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {requests.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Awaiting Action
            </p>
            <p className="mt-1 text-2xl font-semibold text-indigo-700">
              {awaitingActionCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active Work Orders
            </p>
            <p className="mt-1 text-2xl font-semibold text-sky-700">
              {activeWoCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active Alerts
            </p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                alerts.length > 0 ? "text-red-700" : "text-slate-900"
              }`}
            >
              {alerts.length}
            </p>
          </div>
        </div>

        {alerts.length > 0 && (
          <section className="rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-800">
              <AlertTriangle className="h-4 w-4" />
              Active Escalation Alerts ({alerts.length})
            </div>
            <ul className="space-y-2">
              {alerts.map((alert) => (
                <li
                  key={alert.alert_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${URGENCY_STYLES[alert.severity]}`}
                    >
                      {URGENCY_LABELS[alert.severity]}
                    </span>
                    <span className="font-medium text-slate-900">
                      {alert.request_code || alert.work_order_code || "Alert"}
                    </span>
                    <span className="text-slate-700">{alert.reason}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatAmmanDateTime(alert.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {successMessage && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage("")}
              aria-label="Dismiss message"
              className="text-emerald-700 hover:text-emerald-900"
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
              onClick={() => setActiveTab("REQUESTS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "REQUESTS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              Service Requests ({requests.length})
            </button>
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
              Work Orders ({workOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("TECHNICIANS")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                activeTab === "TECHNICIANS"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Technicians ({technicians.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "REQUESTS" && (
              <>
                <select
                  aria-label="Filter requests by status"
                  value={requestStatusFilter}
                  onChange={(e) => setRequestStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
                >
                  <option value="ALL">All statuses</option>
                  {REQUEST_STATUS_FILTERS.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter requests by urgency"
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
                >
                  <option value="ALL">All urgencies</option>
                  {URGENCY_FILTERS.map((level) => (
                    <option key={level} value={level}>
                      {URGENCY_LABELS[level]}
                    </option>
                  ))}
                </select>
              </>
            )}

            {activeTab === "WORK_ORDERS" && (
              <select
                aria-label="Filter work orders by status"
                value={woStatusFilter}
                onChange={(e) => setWoStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
              >
                <option value="ALL">All statuses</option>
                {WO_STATUS_FILTERS.map((status) => (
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

        {activeTab === "REQUESTS" && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Loading service requests...
              </div>
            ) : visibleRequests.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No service requests match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Issue / Requester</th>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Urgency</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Submitted (Amman)</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleRequests.map((req) => {
                      const isExpanded = expandedRequestId === req.request_id;
                      const canReview = req.status === "SUBMITTED";
                      const canConvertOrReject = [
                        "SUBMITTED",
                        "REVIEWED",
                      ].includes(req.status);
                      const photoCount =
                        (req.issue_photos?.length ?? 0) +
                        (req.completion_photos?.length ?? 0);

                      return (
                        <Fragment key={req.request_id}>
                          <tr
                            onClick={() =>
                              setExpandedRequestId((prev) =>
                                prev === req.request_id ? null : req.request_id,
                              )
                            }
                            className="cursor-pointer hover:bg-slate-50"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                              <p>{req.request_code}</p>
                              {req.work_order_code && (
                                <p className="text-xs font-normal text-sky-700">
                                  {req.work_order_code}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {req.issue_type}
                              </p>
                              <p className="text-xs text-slate-500">
                                {req.requester_name}
                              </p>
                              {photoCount > 0 && (
                                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  <Camera className="h-3 w-3" />
                                  {photoCount}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              <p>
                                {req.building_code} - Room {req.room_number}
                              </p>
                              {req.asset_name && (
                                <p className="text-xs text-slate-500">
                                  {req.asset_name}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${URGENCY_STYLES[req.urgency_level]}`}
                              >
                                {URGENCY_LABELS[req.urgency_level]}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[req.status]}`}
                              >
                                {STATUS_LABELS[req.status]}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                              {formatAmmanDateTime(req.submitted_at)}
                            </td>
                            <td
                              className="whitespace-nowrap px-4 py-3 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                {canReview && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSuccessMessage("");
                                      setModalAction({
                                        type: "REVIEW",
                                        request: req,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Review
                                  </button>
                                )}
                                {canConvertOrReject && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSuccessMessage("");
                                        setModalAction({
                                          type: "CREATE_WO",
                                          request: req,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                                    >
                                      <Wrench className="h-3.5 w-3.5" />
                                      Create WO
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSuccessMessage("");
                                        setModalAction({
                                          type: "REJECT",
                                          request: req,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      Reject
                                    </button>
                                  </>
                                )}
                                {!canConvertOrReject && (
                                  <span className="text-xs text-slate-400">
                                    {req.technician_name
                                      ? `Assigned: ${req.technician_name}`
                                      : "No actions"}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50">
                              <td colSpan={7} className="px-4 py-4">
                                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                                  <div className="sm:col-span-2">
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Description
                                    </dt>
                                    <dd className="mt-1 whitespace-pre-wrap text-slate-800">
                                      {req.description}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Requester Contact
                                    </dt>
                                    <dd className="mt-1 text-slate-800">
                                      {req.preferred_contact}
                                    </dd>
                                    <dd className="text-xs text-slate-500">
                                      {req.requester_email}
                                    </dd>
                                  </div>
                                  {(req.issue_photos?.length ?? 0) > 0 && (
                                    <div className="sm:col-span-3">
                                      <PhotoGallery
                                        title="Issue Report Photos"
                                        photos={req.issue_photos ?? []}
                                      />
                                    </div>
                                  )}
                                  {(req.completion_photos?.length ?? 0) > 0 && (
                                    <div className="sm:col-span-3">
                                      <PhotoGallery
                                        title="Completion Proof Photos"
                                        photos={req.completion_photos ?? []}
                                      />
                                    </div>
                                  )}
                                  {req.rejection_reason && (
                                    <div className="sm:col-span-3 rounded-lg border border-red-200 bg-red-50 p-3">
                                      <dt className="text-xs font-medium uppercase tracking-wide text-red-700">
                                        Rejection Reason
                                      </dt>
                                      <dd className="mt-1 text-red-800">
                                        {req.rejection_reason}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === "WORK_ORDERS" && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Loading work orders...
              </div>
            ) : visibleWorkOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No work orders match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Work Order</th>
                      <th className="px-4 py-3">Request / Issue</th>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Urgency</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Technician</th>
                      <th className="px-4 py-3">Due Date (Amman)</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleWorkOrders.map((wo) => {
                      const isExpanded =
                        expandedWorkOrderId === wo.work_order_id;
                      const canAssign = ["OPEN", "ASSIGNED"].includes(
                        wo.status,
                      );
                      const photoCount =
                        (wo.issue_photos?.length ?? 0) +
                        (wo.completion_photos?.length ?? 0);

                      return (
                        <Fragment key={wo.work_order_id}>
                          <tr
                            onClick={() =>
                              setExpandedWorkOrderId((prev) =>
                                prev === wo.work_order_id
                                  ? null
                                  : wo.work_order_id,
                              )
                            }
                            className="cursor-pointer hover:bg-slate-50"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                              <p>{wo.work_order_code}</p>
                              <p className="text-xs font-normal text-slate-500">
                                {formatAmmanDateTime(wo.created_at)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {wo.request_code}
                              </p>
                              <p className="text-xs text-slate-500">
                                {wo.issue_type}
                              </p>
                              {photoCount > 0 && (
                                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  <Camera className="h-3 w-3" />
                                  {photoCount}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              <p>
                                {wo.building_code} - Room {wo.room_number}
                              </p>
                              {wo.asset_name && (
                                <p className="text-xs text-slate-500">
                                  {wo.asset_name}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${URGENCY_STYLES[wo.urgency_level]}`}
                              >
                                {URGENCY_LABELS[wo.urgency_level]}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${WORK_ORDER_STATUS_STYLES[wo.status]}`}
                              >
                                {WORK_ORDER_STATUS_LABELS[wo.status]}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {wo.technician_name || (
                                <span className="text-slate-400">
                                  Unassigned
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                              {wo.due_date
                                ? formatAmmanDateTime(wo.due_date)
                                : "No due date"}
                            </td>
                            <td
                              className="whitespace-nowrap px-4 py-3 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {canAssign ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSuccessMessage("");
                                    setModalAction({
                                      type: "ASSIGN",
                                      workOrder: wo,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  {wo.technician_id ? "Reassign" : "Assign"}
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">
                                  Locked
                                </span>
                              )}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50">
                              <td colSpan={8} className="px-4 py-4">
                                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                                  <div className="sm:col-span-2">
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Issue Description
                                    </dt>
                                    <dd className="mt-1 whitespace-pre-wrap text-slate-800">
                                      {wo.description}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Coordinator
                                    </dt>
                                    <dd className="mt-1 text-slate-800">
                                      {wo.coordinator_name}
                                    </dd>
                                    <dt className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Last Updated
                                    </dt>
                                    <dd className="mt-1 text-slate-700 tabular-nums">
                                      {formatAmmanDateTime(wo.updated_at)}
                                    </dd>
                                  </div>

                                  {(wo.issue_photos?.length ?? 0) > 0 && (
                                    <div className="sm:col-span-3">
                                      <PhotoGallery
                                        title="Issue Report Photos"
                                        photos={wo.issue_photos ?? []}
                                      />
                                    </div>
                                  )}

                                  {wo.repair_notes && (
                                    <div className="sm:col-span-3 rounded-lg border border-slate-200 bg-white p-3">
                                      <dt className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                                        <span>
                                          Technician Repair Notes
                                          {wo.technician_name
                                            ? ` · ${wo.technician_name}`
                                            : ""}
                                        </span>
                                        {wo.completed_at && (
                                          <span className="font-normal normal-case tabular-nums">
                                            {formatAmmanDateTime(
                                              wo.completed_at,
                                            )}
                                          </span>
                                        )}
                                      </dt>
                                      <dd className="mt-1 whitespace-pre-wrap text-slate-800">
                                        {wo.repair_notes}
                                      </dd>
                                    </div>
                                  )}

                                  {(wo.completion_photos?.length ?? 0) > 0 && (
                                    <div className="sm:col-span-3">
                                      <PhotoGallery
                                        title="Completion Proof Photos"
                                        photos={wo.completion_photos ?? []}
                                      />
                                    </div>
                                  )}
                                </dl>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === "TECHNICIANS" && (
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {technicians.map((tech) => (
              <div
                key={tech.user_id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {tech.full_name}
                    </h3>
                    <p className="text-xs text-slate-500">{tech.email}</p>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      tech.availability
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tech.availability ? "Available" : "Unavailable"}
                  </span>
                </div>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Skill</dt>
                    <dd className="font-medium text-slate-900">{tech.skill}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Location</dt>
                    <dd className="text-slate-700">
                      {tech.current_location || "Not set"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="text-slate-700">
                      {tech.phone_number || "Not set"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-slate-100 pt-2">
                    <dt className="text-slate-500">Active Jobs</dt>
                    <dd className="font-semibold text-slate-900">
                      {tech.active_job_count}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </section>
        )}
      </main>

      {modalAction && (
        <CoordinatorActionModal
          key={modalKey}
          action={modalAction}
          technicians={technicians}
          onClose={() => setModalAction(null)}
          onSuccess={handleModalSuccess}
        />
      )}
    </div>
  );
}
