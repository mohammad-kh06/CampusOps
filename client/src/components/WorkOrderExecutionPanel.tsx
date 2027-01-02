import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Package,
  Play,
  Plus,
  Save,
  Square,
  X,
} from "lucide-react";
import { PhotoGallery } from "./PhotoGallery";
import { PhotoUploadInput } from "./PhotoUploadInput";
import { api } from "../lib/api";
import { revokePendingPhotos } from "../types/photos";
import type { PendingPhoto } from "../types/photos";
import {
  formatAmmanDateTime,
  URGENCY_LABELS,
  URGENCY_STYLES,
} from "../types/requests";
import { TASK_STEP_LABELS, TASK_STEP_OPTIONS } from "../types/technician";
import type {
  SparePart,
  TaskStepType,
  TechnicianWorkOrder,
} from "../types/technician";
import {
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_STYLES,
} from "../types/workOrders";

interface WorkOrderExecutionPanelProps {
  workOrder: TechnicianWorkOrder;
  spareParts: SparePart[];
  onRefresh: () => Promise<void>;
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.error;
    if (typeof message === "string") {
      return message;
    }
  }
  return fallback;
}

export function WorkOrderExecutionPanel({
  workOrder,
  spareParts,
  onRefresh,
}: WorkOrderExecutionPanelProps) {
  const [notesDraft, setNotesDraft] = useState(workOrder.repair_notes || "");
  const [completionPhotos, setCompletionPhotos] = useState<PendingPhoto[]>([]);
  const [stepType, setStepType] = useState<TaskStepType>("INSPECTION");
  const [stepNotes, setStepNotes] = useState("");
  const [selectedPartId, setSelectedPartId] = useState("");
  const [partQuantity, setPartQuantity] = useState("1");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{
    tone: "success" | "warning";
    text: string;
  } | null>(null);

  const completionPhotosRef = useRef<PendingPhoto[]>([]);

  useEffect(() => {
    completionPhotosRef.current = completionPhotos;
  }, [completionPhotos]);

  useEffect(() => {
    return () => {
      revokePendingPhotos(completionPhotosRef.current);
    };
  }, []);

  const canEdit =
    workOrder.status === "ASSIGNED" || workOrder.status === "IN_PROGRESS";
  const canStart = workOrder.status === "ASSIGNED";
  const isInProgress = workOrder.status === "IN_PROGRESS";

  const incompleteSteps = workOrder.task_steps.filter(
    (step) => !step.completion_status,
  );
  const completedStepCount =
    workOrder.task_steps.length - incompleteSteps.length;
  const hasIncompleteSteps = incompleteSteps.length > 0;
  const incompleteStepSummary = Array.from(
    new Set(incompleteSteps.map((step) => TASK_STEP_LABELS[step.step_type])),
  ).join(", ");

  function getIncompleteStepsMessage(): string {
    const count = incompleteSteps.length;
    return `Complete ${count} remaining task ${count === 1 ? "step" : "steps"} (${incompleteStepSummary}) before submitting for verification.`;
  }

  const selectedPart =
    spareParts.find((part) => part.part_id === selectedPartId) || null;
  const parsedQuantity = Number.parseInt(partQuantity, 10);
  const isQuantityValid =
    Number.isInteger(parsedQuantity) &&
    parsedQuantity >= 1 &&
    parsedQuantity <= 1000;
  const hasShortfall =
    selectedPart !== null &&
    isQuantityValid &&
    parsedQuantity > selectedPart.quantity_in_stock;

  async function handleStartWork() {
    setError("");
    setNotice(null);
    setBusyAction("START");

    try {
      await api.patch(`/api/work-orders/${workOrder.work_order_id}/start`);
      await onRefresh();
      setNotice({
        tone: "success",
        text: `${workOrder.work_order_code} is now In Progress.`,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to start this work order."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveNotes() {
    setError("");
    setNotice(null);
    setBusyAction("NOTES");

    try {
      await api.patch(`/api/work-orders/${workOrder.work_order_id}/notes`, {
        repair_notes: notesDraft,
      });
      await onRefresh();
      setNotice({ tone: "success", text: "Repair notes saved." });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to save repair notes."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice(null);
    setBusyAction("ADD_STEP");

    try {
      await api.post(`/api/work-orders/${workOrder.work_order_id}/steps`, {
        step_type: stepType,
        notes: stepNotes.trim() || null,
      });
      setStepNotes("");
      await onRefresh();
      setNotice({ tone: "success", text: "Task step added." });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to add task step."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleStep(stepId: string, nextStatus: boolean) {
    setError("");
    setNotice(null);
    setBusyAction(`STEP_${stepId}`);

    try {
      await api.patch(
        `/api/work-orders/${workOrder.work_order_id}/steps/${stepId}`,
        { completion_status: nextStatus },
      );
      await onRefresh();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to update task step."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogPart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice(null);

    if (!selectedPartId) {
      setError("Please select a spare part.");
      return;
    }

    if (!isQuantityValid) {
      setError("Quantity must be a whole number between 1 and 1000.");
      return;
    }

    setBusyAction("LOG_PART");
    try {
      const res = await api.post<{
        part_stock_after: number;
        flagged_for_purchase: boolean;
        low_stock_alert: boolean;
      }>(`/api/work-orders/${workOrder.work_order_id}/parts`, {
        part_id: selectedPartId,
        quantity: parsedQuantity,
      });

      setSelectedPartId("");
      setPartQuantity("1");
      await onRefresh();

      if (res.data.flagged_for_purchase) {
        setNotice({
          tone: "warning",
          text: `Insufficient stock (${res.data.part_stock_after} available). Reserved and flagged for purchase approval with an alert.`,
        });
      } else if (res.data.low_stock_alert) {
        setNotice({
          tone: "warning",
          text: `Part logged. Low stock alert triggered (${res.data.part_stock_after} remaining).`,
        });
      } else {
        setNotice({
          tone: "success",
          text: `Part logged. Stock remaining: ${res.data.part_stock_after}.`,
        });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to log spare part."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCompleteWorkOrder() {
    setError("");
    setNotice(null);

    if (hasIncompleteSteps) {
      setError(getIncompleteStepsMessage());
      return;
    }

    const trimmedNotes = notesDraft.trim();
    if (!trimmedNotes) {
      setError("Repair notes are required before submitting for verification.");
      return;
    }

    setBusyAction("COMPLETE");
    try {
      if (completionPhotos.length > 0) {
        const formData = new FormData();
        formData.append("repair_notes", trimmedNotes);
        for (const photo of completionPhotos) {
          formData.append("photos", photo.file);
        }
        formData.append(
          "captions",
          JSON.stringify(completionPhotos.map((photo) => photo.caption.trim())),
        );

        await api.post(
          `/api/work-orders/${workOrder.work_order_id}/complete`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } },
        );
      } else {
        await api.post(`/api/work-orders/${workOrder.work_order_id}/complete`, {
          repair_notes: trimmedNotes,
        });
      }

      revokePendingPhotos(completionPhotos);
      completionPhotosRef.current = [];
      setCompletionPhotos([]);
      await onRefresh();
      setNotice({
        tone: "success",
        text: `${workOrder.work_order_code} submitted for verification.`,
      });
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          "Unable to submit work order for verification.",
        ),
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-slate-900">
              {workOrder.work_order_code}
            </h2>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${URGENCY_STYLES[workOrder.urgency_level]}`}
            >
              {URGENCY_LABELS[workOrder.urgency_level]}
            </span>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${WORK_ORDER_STATUS_STYLES[workOrder.status]}`}
            >
              {WORK_ORDER_STATUS_LABELS[workOrder.status]}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {workOrder.request_code} · {workOrder.issue_type} ·{" "}
            {workOrder.building_code} - Room {workOrder.room_number}
            {workOrder.asset_name ? ` (${workOrder.asset_name})` : ""}
          </p>
        </div>

        {canStart && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleStartWork}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {busyAction === "START" ? "Starting..." : "Start Work"}
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
            notice.tone === "warning"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {workOrder.status === "PENDING_VERIFICATION" && (
        <div className="flex items-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm text-purple-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Submitted for verification
            {workOrder.completed_at
              ? ` on ${formatAmmanDateTime(workOrder.completed_at)}`
              : ""}
            . Waiting on requester confirmation.
          </span>
        </div>
      )}

      <dl className="grid grid-cols-1 gap-4 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Requester
          </dt>
          <dd className="mt-1 font-medium text-slate-900">
            {workOrder.requester_name}
          </dd>
          <dd className="text-xs text-slate-600">
            {workOrder.preferred_contact}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Coordinator
          </dt>
          <dd className="mt-1 font-medium text-slate-900">
            {workOrder.coordinator_name}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Assigned (Amman)
          </dt>
          <dd className="mt-1 text-slate-800">
            {formatAmmanDateTime(workOrder.created_at)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Due Date (Amman)
          </dt>
          <dd className="mt-1 text-slate-800">
            {workOrder.due_date
              ? formatAmmanDateTime(workOrder.due_date)
              : "No due date"}
          </dd>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Issue Description
          </dt>
          <dd className="mt-1 whitespace-pre-wrap text-slate-800">
            {workOrder.description}
          </dd>
        </div>
      </dl>

      {(workOrder.issue_photos?.length ?? 0) > 0 && (
        <PhotoGallery
          title="Issue Report Photos"
          photos={workOrder.issue_photos ?? []}
        />
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="wo-repair-notes"
            className="text-sm font-semibold text-slate-900"
          >
            Repair Notes
          </label>
          <span className="text-xs text-slate-500">
            {notesDraft.length}/4000
          </span>
        </div>

        <textarea
          id="wo-repair-notes"
          rows={3}
          maxLength={4000}
          disabled={!canEdit}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="Document diagnosis, actions taken, and verification checks..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
        />

        {isInProgress && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <PhotoUploadInput
              photos={completionPhotos}
              onChange={setCompletionPhotos}
              disabled={busyAction !== null}
              label="Completion Proof Photos (optional)"
              helperText="JPG, PNG, or WebP · Max 5 MB each · Up to 5 photos · Uploaded when you submit for verification"
            />
          </div>
        )}

        {(workOrder.completion_photos?.length ?? 0) > 0 && (
          <PhotoGallery
            title="Completion Proof Photos"
            photos={workOrder.completion_photos ?? []}
          />
        )}

        {isInProgress && hasIncompleteSteps && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{getIncompleteStepsMessage()}</span>
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSaveNotes}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {busyAction === "NOTES" ? "Saving..." : "Save Notes"}
            </button>

            {isInProgress && (
              <button
                type="button"
                disabled={busyAction !== null || hasIncompleteSteps}
                onClick={handleCompleteWorkOrder}
                title={
                  hasIncompleteSteps ? getIncompleteStepsMessage() : undefined
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busyAction === "COMPLETE"
                  ? "Submitting..."
                  : "Submit for Verification"}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Task Checklist ({workOrder.task_steps.length})
          </h3>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              {completedStepCount}/{workOrder.task_steps.length} completed
            </span>
            {hasIncompleteSteps && (
              <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                {incompleteSteps.length} remaining
              </span>
            )}
          </span>
        </div>

        {workOrder.task_steps.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">
            No checklist steps added yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {workOrder.task_steps.map((step) => {
              const isToggling = busyAction === `STEP_${step.step_id}`;
              return (
                <li
                  key={step.step_id}
                  className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <button
                    type="button"
                    disabled={!canEdit || busyAction !== null}
                    onClick={() =>
                      handleToggleStep(step.step_id, !step.completion_status)
                    }
                    className="flex items-start gap-2.5 text-left disabled:cursor-default"
                  >
                    {step.completion_status ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <p
                        className={`font-medium ${
                          step.completion_status
                            ? "text-slate-500 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {TASK_STEP_LABELS[step.step_type]}
                        {isToggling ? " (updating...)" : ""}
                      </p>
                      {step.notes && (
                        <p className="text-xs text-slate-600">{step.notes}</p>
                      )}
                    </div>
                  </button>
                  {step.completed_at && (
                    <span className="shrink-0 text-xs text-slate-500">
                      {formatAmmanDateTime(step.completed_at)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canEdit && (
          <form
            onSubmit={handleAddStep}
            className="grid grid-cols-1 gap-2 sm:grid-cols-12"
          >
            <select
              aria-label="Task step type"
              value={stepType}
              onChange={(e) => setStepType(e.target.value as TaskStepType)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 sm:col-span-4"
            >
              {TASK_STEP_OPTIONS.map((type) => (
                <option key={type} value={type}>
                  {TASK_STEP_LABELS[type]}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={1000}
              value={stepNotes}
              onChange={(e) => setStepNotes(e.target.value)}
              placeholder="Optional step note (e.g., isolated breaker B2)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 sm:col-span-6"
            />
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-2"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>
        )}
      </section>

      <section className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Spare Parts Used ({workOrder.part_usage.length})
          </h3>
        </div>

        {workOrder.part_usage.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">
            No spare parts logged on this work order yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Part</th>
                  <th className="px-3 py-2">Used</th>
                  <th className="px-3 py-2">Reserved</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {workOrder.part_usage.map((usage) => (
                  <tr key={usage.usage_id}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-900">
                        {usage.part_name}
                      </p>
                      {usage.part_code && (
                        <p className="text-xs text-slate-500">
                          {usage.part_code}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {usage.quantity_used}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {usage.quantity_reserved}
                    </td>
                    <td className="px-3 py-2">
                      {usage.needs_purchase_approval ? (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                          Purchase approval needed
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          Deducted
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {isInProgress ? (
          <form onSubmit={handleLogPart} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                aria-label="Spare part"
                value={selectedPartId}
                onChange={(e) => setSelectedPartId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 sm:col-span-7"
              >
                <option value="">Select spare part...</option>
                {spareParts.map((part) => (
                  <option key={part.part_id} value={part.part_id}>
                    {part.part_name}
                    {part.part_code ? ` (${part.part_code})` : ""} —{" "}
                    {part.quantity_in_stock} in stock
                  </option>
                ))}
              </select>
              <input
                type="number"
                aria-label="Quantity"
                min={1}
                max={1000}
                step={1}
                value={partQuantity}
                onChange={(e) => setPartQuantity(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 sm:col-span-2"
              />
              <button
                type="submit"
                disabled={busyAction !== null || spareParts.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-3"
              >
                <Plus className="h-4 w-4" />
                {busyAction === "LOG_PART" ? "Logging..." : "Log Part"}
              </button>
            </div>

            {hasShortfall && selectedPart && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Insufficient stock ({selectedPart.quantity_in_stock}{" "}
                  available). Submitting {parsedQuantity} will reserve it and
                  flag a purchase approval alert instead of deducting stock.
                </span>
              </div>
            )}
          </form>
        ) : canStart ? (
          <p className="text-xs text-slate-500">
            Start this work order to log or request spare parts.
          </p>
        ) : null}
      </section>
    </div>
  );
}
