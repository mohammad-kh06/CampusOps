import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { CheckCircle2, RotateCcw, Star, X } from "lucide-react";
import { PhotoGallery } from "./PhotoGallery";
import { api } from "../lib/api";
import { formatAmmanDateTime } from "../types/requests";
import type { ServiceRequest } from "../types/requests";

interface VerifyRepairModalProps {
  request: ServiceRequest;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void>;
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

export function VerifyRepairModal({
  request,
  onClose,
  onSuccess,
}: VerifyRepairModalProps) {
  const [confirmed, setConfirmed] = useState(true);
  const [rating, setRating] = useState<number | null>(5);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const trimmedComment = comment.trim();
    if (!confirmed && !trimmedComment) {
      setError(
        "Please describe what still needs attention to reopen this ticket.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/api/requests/${request.request_id}/verify`, {
        confirmed,
        rating: confirmed ? rating : null,
        comment: trimmedComment || null,
      });

      await onSuccess(
        confirmed
          ? `Request ${request.request_code} confirmed and closed.`
          : `Request ${request.request_code} reopened and sent back to the technician.`,
      );
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = err.response?.data?.error;
        setError(
          typeof message === "string"
            ? message
            : "Unable to submit feedback. Please try again.",
        );
      } else {
        setError("Unable to submit feedback. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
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
        aria-labelledby="verify-repair-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id="verify-repair-title"
              className="text-lg font-semibold text-slate-900"
            >
              Verify Repair — {request.request_code}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {request.building_code} - Room {request.room_number} ·{" "}
              {request.issue_type}
              {request.work_order_code ? ` (${request.work_order_code})` : ""}
            </p>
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

        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium uppercase tracking-wide">
              Technician Repair Notes
              {request.technician_name ? ` · ${request.technician_name}` : ""}
            </span>
            {request.completed_at && (
              <span>{formatAmmanDateTime(request.completed_at)}</span>
            )}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-slate-800">
            {request.repair_notes || "No repair notes provided."}
          </p>
        </div>

        {(request.completion_photos?.length ?? 0) > 0 && (
          <div className="mb-4">
            <PhotoGallery
              title="Completion Proof Photos"
              photos={request.completion_photos ?? []}
            />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setConfirmed(true);
                setError("");
              }}
              className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium ${
                confirmed
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              Issue Resolved
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmed(false);
                setError("");
              }}
              className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium ${
                !confirmed
                  ? "border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-600"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <RotateCcw className="h-4 w-4" />
              Still Has Issue (Reopen)
            </button>
          </div>

          {confirmed && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">
                  Service Rating (optional)
                </span>
                {rating !== null && (
                  <button
                    type="button"
                    onClick={() => setRating(null)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Clear rating
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1">
                {STAR_VALUES.map((value) => {
                  const filled = rating !== null && value <= rating;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-label={`Rate ${value} out of 5 stars`}
                      onClick={() => setRating(value)}
                      className="rounded p-1 hover:bg-slate-100"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          filled
                            ? "fill-amber-400 text-amber-500"
                            : "text-slate-300"
                        }`}
                      />
                    </button>
                  );
                })}
                {rating !== null && (
                  <span className="ml-2 text-xs text-slate-600">
                    {rating}/5
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="verify-comment"
                className="text-sm font-medium text-slate-700"
              >
                {confirmed
                  ? "Feedback Comment (optional)"
                  : "What still needs fixing?"}
              </label>
              <span className="text-xs text-slate-500">
                {comment.length}/2000
              </span>
            </div>
            <textarea
              id="verify-comment"
              rows={3}
              maxLength={2000}
              required={!confirmed}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                confirmed
                  ? "Any feedback on the repair or response time..."
                  : "Explain what is still broken so the technician can follow up..."
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
            />
          </div>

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
                confirmed
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-amber-700 hover:bg-amber-800"
              }`}
            >
              {submitting
                ? "Submitting..."
                : confirmed
                  ? "Confirm & Close"
                  : "Reopen Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
