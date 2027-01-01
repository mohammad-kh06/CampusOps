import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Plus, RefreshCw, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ServiceRequestForm } from "../components/ServiceRequestForm";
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

export function RequesterDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [buildings, setBuildings] = useState<Building[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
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
  }, []);

  async function refreshAll() {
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

  async function handleLogout() {
    setSigningOut(true);
    await logout();
    navigate("/login", { replace: true });
  }

  if (!user) {
    return null;
  }

  const visibleRequests =
    statusFilter === "ALL"
      ? requests
      : requests.filter((req) => req.status === statusFilter);

  const activeCount = requests.filter(
    (req) => req.status !== "CLOSED" && req.status !== "REJECTED",
  ).length;

  const criticalCount = requests.filter(
    (req) =>
      req.urgency_level === "SAFETY_CRITICAL" &&
      req.status !== "CLOSED" &&
      req.status !== "REJECTED",
  ).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              CampusOps
            </p>
            <h1 className="text-lg font-semibold text-slate-900">
              Requester Portal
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

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
              Active
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {activeCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Open Safety Critical
            </p>
            <p className="mt-1 text-2xl font-semibold text-red-700">
              {criticalCount}
            </p>
          </div>
        </div>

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
              onClick={refreshAll}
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
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Issue</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Urgency</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted (Amman)</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleRequests.map((req) => {
                    const isExpanded = expandedId === req.request_id;
                    return (
                      <Fragment key={req.request_id}>
                        <tr
                          onClick={() =>
                            setExpandedId((prev) =>
                              prev === req.request_id ? null : req.request_id,
                            )
                          }
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                            {req.request_code}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {req.issue_type}
                            </p>
                            <p className="max-w-xs truncate text-xs text-slate-500">
                              {req.description}
                            </p>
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
                          <td className="whitespace-nowrap px-4 py-3 text-right text-slate-500">
                            {isExpanded ? (
                              <ChevronUp className="inline h-4 w-4" />
                            ) : (
                              <ChevronDown className="inline h-4 w-4" />
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50">
                            <td colSpan={7} className="px-4 py-4">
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
                                  <dd className="mt-1 text-slate-700">
                                    {formatAmmanDateTime(req.updated_at)}
                                  </dd>
                                </div>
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
      </main>
    </div>
  );
}
