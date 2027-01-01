import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { AlertTriangle, X } from "lucide-react";
import { api } from "../lib/api";
import { URGENCY_LABELS } from "../types/requests";
import type { UrgencyLevel } from "../types/requests";
import type { ModalAction, Technician } from "../types/workOrders";

interface CoordinatorActionModalProps {
  action: ModalAction;
  technicians: Technician[];
  onClose: () => void;
  onSuccess: (message: string) => Promise<void>;
}

const URGENCY_OPTIONS: UrgencyLevel[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "SAFETY_CRITICAL",
];

export function CoordinatorActionModal({
  action,
  technicians,
  onClose,
  onSuccess,
}: CoordinatorActionModalProps) {
  const [urgencyLevel, setUrgencyLevel] = useState<UrgencyLevel>(
    action.type === "ASSIGN"
      ? action.workOrder.urgency_level
      : action.request.urgency_level,
  );
  const [technicianId, setTechnicianId] = useState<string>(
    action.type === "ASSIGN" ? action.workOrder.technician_id || "" : "",
  );
  const [dueDate, setDueDate] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      if (action.type === "REVIEW") {
        await api.patch(`/api/requests/${action.request.request_id}/review`, {
          urgency_level: urgencyLevel,
        });
        await onSuccess(
          `Request ${action.request.request_code} marked as Reviewed.`,
        );
      } else if (action.type === "REJECT") {
        const trimmed = rejectionReason.trim();
        if (!trimmed) {
          setError("Please enter a rejection reason.");
          setSubmitting(false);
          return;
        }
        await api.patch(`/api/requests/${action.request.request_id}/reject`, {
          rejection_reason: trimmed,
        });
        await onSuccess(`Request ${action.request.request_code} rejected.`);
      } else if (action.type === "CREATE_WO") {
        const dueDateIso = dueDate
          ? new Date(`${dueDate}T23:59:00+03:00`).toISOString()
          : null;

        const res = await api.post<{ work_order: { work_order_code: string } }>(
          "/api/work-orders",
          {
            request_id: action.request.request_id,
            technician_id: technicianId || null,
            urgency_level: urgencyLevel,
            due_date: dueDateIso,
          },
        );
        const code = res.data.work_order.work_order_code;
        await onSuccess(
          technicianId
            ? `Work order ${code} created and assigned.`
            : `Work order ${code} created (Open).`,
        );
      } else {
        if (!technicianId) {
          setError("Please select a technician.");
          setSubmitting(false);
          return;
        }
        await api.patch(
          `/api/work-orders/${action.workOrder.work_order_id}/assign`,
          { technician_id: technicianId },
        );
        await onSuccess(
          `Technician assigned to ${action.workOrder.work_order_code}.`,
        );
      }
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = err.response?.data?.error;
        setError(
          typeof message === "string"
            ? message
            : "Action failed. Please try again.",
        );
      } else {
        setError("Action failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  let title: string;
  let subtitle: string;
  let submitLabel: string;

  if (action.type === "REVIEW") {
    title = `Review ${action.request.request_code}`;
    subtitle = `${action.request.building_code} - Room ${action.request.room_number} · ${action.request.issue_type}`;
    submitLabel = "Mark as Reviewed";
  } else if (action.type === "REJECT") {
    title = `Reject ${action.request.request_code}`;
    subtitle = `${action.request.building_code} - Room ${action.request.room_number} · ${action.request.issue_type}`;
    submitLabel = "Reject Request";
  } else if (action.type === "CREATE_WO") {
    title = `Create Work Order for ${action.request.request_code}`;
    subtitle = `${action.request.building_code} - Room ${action.request.room_number} · ${action.request.issue_type}`;
    submitLabel = "Create Work Order";
  } else {
    title = action.workOrder.technician_id
      ? `Reassign ${action.workOrder.work_order_code}`
      : `Assign ${action.workOrder.work_order_code}`;
    subtitle = `${action.workOrder.building_code} - Room ${action.workOrder.room_number} · ${action.workOrder.issue_type}`;
    submitLabel = action.workOrder.technician_id
      ? "Save Reassignment"
      : "Assign Technician";
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="coordinator-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id="coordinator-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {(action.type === "REVIEW" || action.type === "CREATE_WO") && (
            <div>
              <label
                htmlFor="modal-urgency"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Urgency Level
              </label>
              <select
                id="modal-urgency"
                value={urgencyLevel}
                onChange={(e) =>
                  setUrgencyLevel(e.target.value as UrgencyLevel)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              >
                {URGENCY_OPTIONS.map((level) => (
                  <option key={level} value={level}>
                    {URGENCY_LABELS[level]}
                  </option>
                ))}
              </select>
            </div>
          )}

          {action.type === "CREATE_WO" && (
            <>
              <div>
                <label
                  htmlFor="modal-tech-optional"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Assign Technician (optional)
                </label>
                <select
                  id="modal-tech-optional"
                  value={technicianId}
                  onChange={(e) => setTechnicianId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                >
                  <option value="">Leave unassigned (Open)</option>
                  {technicians.map((tech) => (
                    <option key={tech.user_id} value={tech.user_id}>
                      {tech.full_name} — {tech.skill} ({tech.active_job_count}{" "}
                      active{tech.availability ? "" : ", Unavailable"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="modal-due-date"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Due Date (optional, Amman time)
                </label>
                <input
                  id="modal-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </>
          )}

          {action.type === "ASSIGN" && (
            <div>
              <label
                htmlFor="modal-tech-required"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Technician
              </label>
              <select
                id="modal-tech-required"
                required
                value={technicianId}
                onChange={(e) => setTechnicianId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              >
                <option value="">Select technician...</option>
                {technicians.map((tech) => (
                  <option key={tech.user_id} value={tech.user_id}>
                    {tech.full_name} — {tech.skill} ({tech.active_job_count}{" "}
                    active{tech.availability ? "" : ", Unavailable"})
                  </option>
                ))}
              </select>
            </div>
          )}

          {action.type === "REJECT" && (
            <>
              {action.request.urgency_level === "SAFETY_CRITICAL" && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Rejecting this Safety Critical request will automatically
                    clear its open escalation alert.
                  </span>
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="modal-reject-reason"
                    className="text-sm font-medium text-slate-700"
                  >
                    Rejection Reason
                  </label>
                  <span className="text-xs text-slate-500">
                    {rejectionReason.length}/1000
                  </span>
                </div>
                <textarea
                  id="modal-reject-reason"
                  required
                  rows={3}
                  maxLength={1000}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Explain why this request is being rejected (e.g., duplicate report, out of scope)..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60 ${
                action.type === "REJECT"
                  ? "bg-red-700 hover:bg-red-800"
                  : "bg-slate-900 hover:bg-slate-800"
              }`}
            >
              {submitting ? "Saving..." : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
