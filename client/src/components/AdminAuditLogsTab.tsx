import { Fragment, useEffect, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ScrollText,
  Search,
} from "lucide-react";
import { api } from "../lib/api";
import { formatAmmanDateTime } from "../types/requests";
import { ROLE_LABELS } from "../types/admin";
import type {
  AuditLogActorFacet,
  AuditLogEntry,
  AuditLogsResponse,
} from "../types/admin";

const PAGE_SIZE = 25;

interface AuditFilters {
  search: string;
  action: string;
  entity_type: string;
  actor_id: string;
  from_date: string;
  to_date: string;
}

const EMPTY_FILTERS: AuditFilters = {
  search: "",
  action: "ALL",
  entity_type: "ALL",
  actor_id: "ALL",
  from_date: "",
  to_date: "",
};

interface AdminAuditLogsTabProps {
  refreshSignal: number;
}

export function AdminAuditLogsTab({ refreshSignal }: AdminAuditLogsTabProps) {
  const [draftFilters, setDraftFilters] = useState<AuditFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<AuditFilters>(EMPTY_FILTERS);
  const [offset, setOffset] = useState(0);

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [actions, setActions] = useState<string[]>([]);
  const [entityTypes, setEntityTypes] = useState<string[]>([]);
  const [actors, setActors] = useState<AuditLogActorFacet[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams();
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    if (appliedFilters.search.trim()) {
      params.set("search", appliedFilters.search.trim());
    }
    if (appliedFilters.action !== "ALL") {
      params.set("action", appliedFilters.action);
    }
    if (appliedFilters.entity_type !== "ALL") {
      params.set("entity_type", appliedFilters.entity_type);
    }
    if (appliedFilters.actor_id !== "ALL") {
      params.set("actor_id", appliedFilters.actor_id);
    }
    if (appliedFilters.from_date) {
      params.set("from_date", appliedFilters.from_date);
    }
    if (appliedFilters.to_date) {
      params.set("to_date", appliedFilters.to_date);
    }

    api
      .get<AuditLogsResponse>(`/api/admin/audit-logs?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setLogs(res.data.logs);
        setTotal(res.data.total);
        setActions(res.data.facets.actions);
        setEntityTypes(res.data.facets.entity_types);
        setActors(res.data.facets.actors);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        if (
          axios.isAxiosError(err) &&
          typeof err.response?.data?.error === "string"
        ) {
          setError(err.response.data.error);
        } else {
          setError("Unable to load audit logs. Please try again.");
        }
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appliedFilters, offset, refreshSignal]);

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      draftFilters.from_date &&
      draftFilters.to_date &&
      draftFilters.from_date > draftFilters.to_date
    ) {
      setError("Start date cannot be later than end date.");
      return;
    }

    setError("");
    setLoading(true);
    setExpandedId(null);
    setOffset(0);
    setAppliedFilters({ ...draftFilters });
  }

  function handleResetFilters() {
    setError("");
    setLoading(true);
    setExpandedId(null);
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setOffset(0);
  }

  const startRow = total === 0 ? 0 : offset + 1;
  const endRow = Math.min(offset + logs.length, total);
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < total;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-6 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-slate-600" />
            <h2 className="text-base font-semibold text-slate-900">
              System Audit Logs ({total})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Read-only history · click any row to inspect JSON details
          </span>
        </div>

        <form
          onSubmit={handleApplyFilters}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12"
        >
          <div className="relative lg:col-span-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={draftFilters.search}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, search: e.target.value }))
              }
              placeholder="Search action, ID, or details..."
              aria-label="Search audit logs"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <select
            aria-label="Filter by action"
            value={draftFilters.action}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, action: e.target.value }))
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900 lg:col-span-2"
          >
            <option value="ALL">All actions</option>
            {actions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by entity type"
            value={draftFilters.entity_type}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                entity_type: e.target.value,
              }))
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900 lg:col-span-2"
          >
            <option value="ALL">All entities</option>
            {entityTypes.map((entity) => (
              <option key={entity} value={entity}>
                {entity}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by actor"
            value={draftFilters.actor_id}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, actor_id: e.target.value }))
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900 lg:col-span-2"
          >
            <option value="ALL">All actors</option>
            <option value="SYSTEM">System (Automated)</option>
            {actors.map((actor) => (
              <option key={actor.user_id} value={actor.user_id}>
                {actor.full_name} ({ROLE_LABELS[actor.role]})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 lg:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-6">
            <label
              htmlFor="audit-from-date"
              className="whitespace-nowrap text-xs font-medium text-slate-600"
            >
              From (Amman):
            </label>
            <input
              id="audit-from-date"
              type="date"
              value={draftFilters.from_date}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  from_date: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-slate-900"
            />
            <label
              htmlFor="audit-to-date"
              className="whitespace-nowrap text-xs font-medium text-slate-600"
            >
              To:
            </label>
            <input
              id="audit-to-date"
              type="date"
              value={draftFilters.to_date}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  to_date: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-slate-900"
            />
          </div>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Loading audit logs...
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          No audit log entries match the current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp (Amman)</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Record ID</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {logs.map((log) => {
                const isExpanded = expandedId === log.log_id;
                return (
                  <Fragment key={log.log_id}>
                    <tr
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === log.log_id ? null : log.log_id,
                        )
                      }
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatAmmanDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {log.actor_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {log.actor_role
                            ? `${ROLE_LABELS[log.actor_role]}${log.actor_email ? ` · ${log.actor_email}` : ""}`
                            : "Automated process"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-800">
                          {log.action}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-700">
                        {log.entity_type}
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500"
                        title={log.record_id}
                      >
                        {log.record_id.slice(0, 8)}…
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
                        <td colSpan={6} className="px-4 py-4">
                          <div className="space-y-2 text-xs">
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-600">
                              <span>
                                <strong className="text-slate-700">
                                  Log ID:
                                </strong>{" "}
                                <code className="font-mono">{log.log_id}</code>
                              </span>
                              <span>
                                <strong className="text-slate-700">
                                  Record ID:
                                </strong>{" "}
                                <code className="font-mono">
                                  {log.record_id}
                                </code>
                              </span>
                            </div>
                            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800">
                              {JSON.stringify(log.details, null, 2)}
                            </pre>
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3 text-xs text-slate-600">
        <span>
          Showing <strong>{startRow}</strong>–<strong>{endRow}</strong> of{" "}
          <strong>{total}</strong> event(s)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canPrev || loading}
            onClick={() => {
              setLoading(true);
              setExpandedId(null);
              setOffset((prev) => Math.max(0, prev - PAGE_SIZE));
            }}
            className="rounded border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={!canNext || loading}
            onClick={() => {
              setLoading(true);
              setExpandedId(null);
              setOffset((prev) => prev + PAGE_SIZE);
            }}
            className="rounded border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
