import { Fragment, useEffect, useState } from "react";
import {
  ArrowRight,
  Bell,
  Camera,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PhotoGallery } from "../components/PhotoGallery";
import { PortalHeader } from "../components/PortalHeader";
import { RequestStatusTimeline } from "../components/RequestStatusTimeline";
import { ServiceRequestForm } from "../components/ServiceRequestForm";
import { VerifyRepairModal } from "../components/VerifyRepairModal";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import {
  formatAmmanDateTime,
  STATUS_LABELS,
  STATUS_STYLES,
  URGENCY_LABELS,
  URGENCY_STYLES,
} from "../types/requests";
import type {
  Asset,
  Building,
  LocationsResponse,
  RequestStatus,
  Room,
  ServiceRequest,
} from "../types/requests";

const STATUS_FILTER_OPTIONS: RequestStatus[] = [
  "SUBMITTED",
  "REVIEWED",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "REJECTED",
];

type StatusSnapshotMap = Record<string, RequestStatus>;

interface StatusChangeNotice {
  request_id: string;
  request_code: string;
  issue_type: string;
  previous_status: RequestStatus;
  current_status: RequestStatus;
  updated_at: string;
}

function getUserScope(email: string): string {
  return email.trim().toLowerCase() || "default";
}

function getSnapshotStorageKey(email: string): string {
  return `campusops:request-status-snapshot:${getUserScope(email)}`;
}

function getDraftStorageKey(email: string): string {
  return `campusops:service-request-draft:${getUserScope(email)}`;
}

function hasSavedRequestDraft(email: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(email));
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return Boolean(
      parsed && typeof parsed === "object" && !Array.isArray(parsed),
    );
  } catch {
    return false;
  }
}

function readStatusSnapshot(email: string): StatusSnapshotMap | null {
  try {
    const raw = window.localStorage.getItem(getSnapshotStorageKey(email));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const result: StatusSnapshotMap = {};
    for (const [id, status] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (
        typeof status === "string" &&
        (STATUS_FILTER_OPTIONS as string[]).includes(status)
      ) {
        result[id] = status as RequestStatus;
      }
    }
    return result;
  } catch {
    return null;
  }
}

function writeStatusSnapshot(email: string, snapshot: StatusSnapshotMap): void {
  try {
    window.localStorage.setItem(
      getSnapshotStorageKey(email),
      JSON.stringify(snapshot),
    );
  } catch {
    // Ignore storage access errors (e.g., restricted browsing mode)
  }
}

function saveFullStatusSnapshot(
  email: string,
  requests: ServiceRequest[],
): void {
  const snapshot: StatusSnapshotMap = {};
  for (const req of requests) {
    snapshot[req.request_id] = req.status;
  }
  writeStatusSnapshot(email, snapshot);
}

function reconcileStatusChanges(
  email: string,
  requests: ServiceRequest[],
  selfUpdatedRequestId?: string | null,
): StatusChangeNotice[] {
  const stored = readStatusSnapshot(email);

  if (!stored) {
    saveFullStatusSnapshot(email, requests);
    return [];
  }

  const nextBaseline: StatusSnapshotMap = { ...stored };
  const changes: StatusChangeNotice[] = [];
  let baselineChanged = false;

  for (const req of requests) {
    const prevStatus = stored[req.request_id];

    if (!prevStatus || req.request_id === selfUpdatedRequestId) {
      if (nextBaseline[req.request_id] !== req.status) {
        nextBaseline[req.request_id] = req.status;
        baselineChanged = true;
      }
      continue;
    }

    if (prevStatus !== req.status) {
      changes.push({
        request_id: req.request_id,
        request_code: req.request_code,
        issue_type: req.issue_type,
        previous_status: prevStatus,
        current_status: req.status,
        updated_at: req.updated_at,
      });
    }
  }

  if (baselineChanged) {
    writeStatusSnapshot(email, nextBaseline);
  }

  changes.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  return changes;
}

export function RequesterDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const userEmail = user?.email ?? "";

  const [buildings, setBuildings] = useState<Building[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [statusChanges, setStatusChanges] = useState<StatusChangeNotice[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<ServiceRequest | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!userEmail) return;
    let active = true;

    Promise.all([
      api.get<LocationsResponse>("/api/locations"),
      api.get<{ requests: ServiceRequest[] }>("/api/requests/mine"),
    ])
      .then(([locationsRes, requestsRes]) => {
        if (!active) return;
        setBuildings(locationsRes.data.buildings);
        setRooms(locationsRes.data.rooms);
        setAssets(locationsRes.data.assets);
        setRequests(requestsRes.data.requests);
        setStatusChanges(
          reconcileStatusChanges(userEmail, requestsRes.data.requests),
        );
      })
      .catch(() => {
        if (!active) return;
        setError("Unable to load your service requests. Please try again.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userEmail]);

  async function refreshAll(options?: {
    selfUpdatedRequestId?: string | null;
  }) {
    setRefreshing(true);
    setError("");
    try {
      const [locationsRes, requestsRes] = await Promise.all([
        api.get<LocationsResponse>("/api/locations"),
        api.get<{ requests: ServiceRequest[] }>("/api/requests/mine"),
      ]);
      setBuildings(locationsRes.data.buildings);
      setRooms(locationsRes.data.rooms);
      setAssets(locationsRes.data.assets);
      setRequests(requestsRes.data.requests);
      if (userEmail) {
        setStatusChanges(
          reconcileStatusChanges(
            userEmail,
            requestsRes.data.requests,
            options?.selfUpdatedRequestId,
          ),
        );
      }
    } catch {
      setError("Unable to refresh data. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRequestCreated(requestCode: string) {
    setShowForm(false);
    setSuccessMessage(`Request ${requestCode} submitted successfully.`);
    setStatusFilter("ALL");
    await refreshAll();
  }

  async function handleVerifySuccess(message: string) {
    const verifiedRequestId = verifyTarget?.request_id ?? null;
    setVerifyTarget(null);
    setSuccessMessage(message);
    await refreshAll({ selfUpdatedRequestId: verifiedRequestId });
  }

  function handleDismissStatusChanges() {
    if (userEmail) {
      saveFullStatusSnapshot(userEmail, requests);
    }
    setStatusChanges([]);
  }

  function handleFocusChangedRequest(requestId: string) {
    setStatusFilter("ALL");
    setExpandedId(requestId);
    window.setTimeout(() => {
      document
        .getElementById(`request-row-${requestId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  }

  async function handleLogout() {
    setSigningOut(true);
    await logout();
    navigate("/login", { replace: true });
  }

  if (!user) {
    return null;
  }

  const hasSavedDraft = !showForm && hasSavedRequestDraft(user.email);

  const visibleRequests =
    statusFilter === "ALL"
      ? requests
      : requests.filter((req) => req.status === statusFilter);

  const activeCount = requests.filter(
    (req) => req.status !== "CLOSED" && req.status !== "REJECTED",
  ).length;

  const pendingVerificationCount = requests.filter(
    (req) => req.status === "PENDING_VERIFICATION",
  ).length;

  const criticalCount = requests.filter(
    (req) =>
      req.urgency_level === "SAFETY_CRITICAL" &&
      req.status !== "CLOSED" &&
      req.status !== "REJECTED",
  ).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader
        title="Requester Portal"
        variant="requester"
        userName={user.full_name}
        userEmail={user.email}
        signingOut={signingOut}
        onLogout={handleLogout}
        maxWidthClass="max-w-6xl"
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Requests
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
              {requests.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
              {activeCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Pending Verification
            </p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-nums ${
                pendingVerificationCount > 0
                  ? "text-teal-700"
                  : "text-slate-900"
              }`}
            >
              {pendingVerificationCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Open Safety Critical
            </p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-nums ${
                criticalCount > 0 ? "text-rose-700" : "text-slate-900"
              }`}
            >
              {criticalCount}
            </p>
          </div>
        </div>

        {statusChanges.length > 0 && (
          <section
            aria-label="Status updates"
            className="rounded-xl border border-sky-200 bg-sky-50 p-4"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-sky-900">
                <Bell className="h-4 w-4 shrink-0 text-sky-700" />
                <span>
                  {statusChanges.length === 1
                    ? "1 request status updated since your last visit"
                    : `${statusChanges.length} request statuses updated since your last visit`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDismissStatusChanges}
                className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
              >
                <X className="h-3.5 w-3.5" />
                Mark as seen
              </button>
            </div>

            <ul className="space-y-2">
              {statusChanges.map((change) => (
                <li key={change.request_id}>
                  <button
                    type="button"
                    onClick={() => handleFocusChangedRequest(change.request_id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-left text-sm transition hover:border-sky-300 hover:bg-sky-50/40"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">
                        {change.request_code}
                      </span>
                      <span className="text-xs text-slate-500">
                        {change.issue_type}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[change.previous_status]}`}
                      >
                        {STATUS_LABELS[change.previous_status]}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[change.current_status]}`}
                      >
                        {STATUS_LABELS[change.current_status]}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {formatAmmanDateTime(change.updated_at)}
                    </span>
                  </button>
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
            className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => refreshAll()}
              className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            My Service Requests
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
            >
              <option value="ALL">All statuses</option>
              {STATUS_FILTER_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => refreshAll()}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => {
                setSuccessMessage("");
                setShowForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              {showForm ? (
                <>
                  <X className="h-4 w-4" />
                  Close Form
                </>
              ) : hasSavedDraft ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Resume Draft
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  New Request
                </>
              )}
            </button>
          </div>
        </div>

        {showForm && (
          <ServiceRequestForm
            buildings={buildings}
            rooms={rooms}
            assets={assets}
            defaultContact={user.email}
            onCreated={handleRequestCreated}
            onCancel={() => setShowForm(false)}
          />
        )}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading your requests...
            </div>
          ) : visibleRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {requests.length === 0
                ? "You have not submitted any service requests yet."
                : "No requests match the selected status filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Issue</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Urgency</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                    <th className="px-4 py-3 text-right">Submitted (Amman)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleRequests.map((req) => {
                    const isExpanded = expandedId === req.request_id;
                    const needsVerification =
                      req.status === "PENDING_VERIFICATION";
                    const photoCount =
                      (req.issue_photos?.length ?? 0) +
                      (req.completion_photos?.length ?? 0);

                    return (
                      <Fragment key={req.request_id}>
                        <tr
                          id={`request-row-${req.request_id}`}
                          onClick={() =>
                            setExpandedId((prev) =>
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
                            <p className="max-w-xs truncate text-xs text-slate-500">
                              {req.description}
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
                          <td className="whitespace-nowrap px-4 py-3">
                            {needsVerification && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSuccessMessage("");
                                  setVerifyTarget(req);
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Verify
                              </button>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600 tabular-nums">
                            {formatAmmanDateTime(req.submitted_at)}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50">
                            <td colSpan={7} className="px-4 py-4">
                              <div className="space-y-4">
                                <RequestStatusTimeline request={req} />

                                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                                  <div className="sm:col-span-2">
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Full Description
                                    </dt>
                                    <dd className="mt-1 whitespace-pre-wrap text-slate-800">
                                      {req.description}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Preferred Contact
                                    </dt>
                                    <dd className="mt-1 text-slate-800">
                                      {req.preferred_contact}
                                    </dd>
                                    <dt className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-500">
                                      Last Updated
                                    </dt>
                                    <dd className="mt-1 text-slate-700 tabular-nums">
                                      {formatAmmanDateTime(req.updated_at)}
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

                                  {req.repair_notes && (
                                    <div className="sm:col-span-3 rounded-lg border border-slate-200 bg-white p-3">
                                      <dt className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                                        <span>
                                          Technician Repair Notes
                                          {req.technician_name
                                            ? ` · ${req.technician_name}`
                                            : ""}
                                        </span>
                                        {req.completed_at && (
                                          <span className="font-normal normal-case tabular-nums">
                                            {formatAmmanDateTime(
                                              req.completed_at,
                                            )}
                                          </span>
                                        )}
                                      </dt>
                                      <dd className="mt-1 whitespace-pre-wrap text-slate-800">
                                        {req.repair_notes}
                                      </dd>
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

                                  {req.feedback_id && (
                                    <div
                                      className={`sm:col-span-3 rounded-lg border p-3 ${
                                        req.feedback_confirmed
                                          ? "border-emerald-200 bg-emerald-50"
                                          : "border-amber-200 bg-amber-50"
                                      }`}
                                    >
                                      <dt
                                        className={`flex flex-wrap items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide ${
                                          req.feedback_confirmed
                                            ? "text-emerald-800"
                                            : "text-amber-900"
                                        }`}
                                      >
                                        <span className="inline-flex items-center gap-1.5">
                                          {req.feedback_confirmed ? (
                                            <>
                                              <CheckCircle2 className="h-3.5 w-3.5" />
                                              Verified & Closed
                                            </>
                                          ) : (
                                            <>
                                              <RotateCcw className="h-3.5 w-3.5" />
                                              Reopened for Follow-up
                                            </>
                                          )}
                                        </span>
                                        {req.feedback_submitted_at && (
                                          <span className="font-normal normal-case tabular-nums">
                                            {formatAmmanDateTime(
                                              req.feedback_submitted_at,
                                            )}
                                          </span>
                                        )}
                                      </dt>
                                      {req.feedback_rating !== null && (
                                        <dd className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
                                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                          {req.feedback_rating}/5
                                        </dd>
                                      )}
                                      {req.feedback_comment && (
                                        <dd
                                          className={`mt-1 whitespace-pre-wrap ${
                                            req.feedback_confirmed
                                              ? "text-emerald-900"
                                              : "text-amber-950"
                                          }`}
                                        >
                                          {req.feedback_comment}
                                        </dd>
                                      )}
                                    </div>
                                  )}

                                  {req.rejection_reason && (
                                    <div className="sm:col-span-3 rounded-lg border border-rose-200 bg-rose-50 p-3">
                                      <dt className="text-xs font-medium uppercase tracking-wide text-rose-700">
                                        Rejection Reason
                                      </dt>
                                      <dd className="mt-1 text-rose-800">
                                        {req.rejection_reason}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              </div>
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
      </main>

      {verifyTarget && (
        <VerifyRepairModal
          key={verifyTarget.request_id}
          request={verifyTarget}
          onClose={() => setVerifyTarget(null)}
          onSuccess={handleVerifySuccess}
        />
      )}
    </div>
  );
}
