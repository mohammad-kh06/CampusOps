import { Check, RotateCcw, XCircle } from "lucide-react";
import { formatAmmanDateTime, STATUS_LABELS } from "../types/requests";
import type { RequestStatus, ServiceRequest } from "../types/requests";

const STANDARD_FLOW: RequestStatus[] = [
  "SUBMITTED",
  "REVIEWED",
  "ASSIGNED",
  "IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
];

const STEP_STYLES: Record<
  RequestStatus,
  { dot: string; ring: string; text: string; line: string }
> = {
  SUBMITTED: {
    dot: "bg-slate-600",
    ring: "ring-4 ring-slate-200",
    text: "text-slate-700",
    line: "bg-slate-400",
  },
  REVIEWED: {
    dot: "bg-amber-500",
    ring: "ring-4 ring-amber-100",
    text: "text-amber-800",
    line: "bg-amber-400",
  },
  ASSIGNED: {
    dot: "bg-indigo-600",
    ring: "ring-4 ring-indigo-100",
    text: "text-indigo-700",
    line: "bg-indigo-400",
  },
  IN_PROGRESS: {
    dot: "bg-blue-600",
    ring: "ring-4 ring-blue-100",
    text: "text-blue-700",
    line: "bg-blue-400",
  },
  PENDING_VERIFICATION: {
    dot: "bg-teal-600",
    ring: "ring-4 ring-teal-100",
    text: "text-teal-700",
    line: "bg-teal-400",
  },
  CLOSED: {
    dot: "bg-emerald-600",
    ring: "ring-4 ring-emerald-100",
    text: "text-emerald-700",
    line: "bg-emerald-500",
  },
  REJECTED: {
    dot: "bg-rose-600",
    ring: "ring-4 ring-rose-100",
    text: "text-rose-700",
    line: "bg-rose-300",
  },
};

interface TimelineStep {
  status: RequestStatus;
  label: string;
  timestamp: string | null;
  state: "completed" | "current" | "rejected" | "upcoming";
}

function buildTimelineSteps(request: ServiceRequest): TimelineStep[] {
  if (request.status === "REJECTED") {
    return [
      {
        status: "SUBMITTED",
        label: STATUS_LABELS.SUBMITTED,
        timestamp: request.submitted_at,
        state: "completed",
      },
      {
        status: "REJECTED",
        label: STATUS_LABELS.REJECTED,
        timestamp: request.updated_at,
        state: "rejected",
      },
    ];
  }

  const currentIndex = STANDARD_FLOW.indexOf(request.status);

  return STANDARD_FLOW.map((status, idx) => {
    let state: TimelineStep["state"] = "upcoming";
    if (
      idx < currentIndex ||
      (request.status === "CLOSED" && idx === currentIndex)
    ) {
      state = "completed";
    } else if (idx === currentIndex) {
      state = "current";
    }

    let timestamp: string | null = null;
    if (status === "SUBMITTED") {
      timestamp = request.submitted_at;
    } else if (status === "PENDING_VERIFICATION") {
      timestamp =
        request.completed_at ??
        (idx === currentIndex ? request.updated_at : null);
    } else if (status === "CLOSED") {
      timestamp =
        request.feedback_submitted_at ??
        (idx === currentIndex ? request.updated_at : null);
    } else if (idx === currentIndex) {
      timestamp = request.updated_at;
    }

    return {
      status,
      label: STATUS_LABELS[status],
      timestamp,
      state,
    };
  });
}

interface RequestStatusTimelineProps {
  request: ServiceRequest;
}

export function RequestStatusTimeline({ request }: RequestStatusTimelineProps) {
  const steps = buildTimelineSteps(request);
  const isRejected = request.status === "REJECTED";
  const currentIndex = STANDARD_FLOW.indexOf(request.status);
  const wasReopened =
    request.status === "IN_PROGRESS" &&
    Boolean(request.feedback_id) &&
    request.feedback_confirmed === false;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3.5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          Status Timeline
        </p>
        {wasReopened && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
            <RotateCcw className="h-3 w-3" />
            Reopened for follow-up
          </span>
        )}
      </div>

      <ol
        className={`grid grid-cols-1 gap-3 md:gap-0 ${
          isRejected ? "md:grid-cols-2" : "md:grid-cols-6"
        }`}
      >
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const stepStyle = STEP_STYLES[step.status];
          const connectorClass = isRejected
            ? STEP_STYLES.REJECTED.line
            : idx < currentIndex
              ? stepStyle.line
              : "bg-slate-200";

          return (
            <li
              key={step.status}
              className="flex items-start gap-3 md:block md:pr-2"
            >
              <div className="flex items-center md:mb-2">
                {step.state === "completed" ? (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${stepStyle.dot}`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                ) : step.state === "rejected" ? (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${STEP_STYLES.REJECTED.dot} ${STEP_STYLES.REJECTED.ring}`}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                  </span>
                ) : step.state === "current" ? (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${stepStyle.dot} ${stepStyle.ring}`}
                  >
                    <span className="h-2 w-2 rounded-full bg-white" />
                  </span>
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100">
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  </span>
                )}

                {!isLast && (
                  <span
                    className={`hidden h-0.5 flex-1 md:ml-1.5 md:block ${connectorClass}`}
                  />
                )}
              </div>

              <div className="min-w-0">
                <p
                  className={`text-xs ${
                    step.state === "rejected"
                      ? `font-semibold ${STEP_STYLES.REJECTED.text}`
                      : step.state === "current"
                        ? `font-semibold ${stepStyle.text}`
                        : step.state === "completed"
                          ? `font-medium ${stepStyle.text}`
                          : "font-medium text-slate-400"
                  }`}
                >
                  {step.label}
                </p>
                {step.timestamp ? (
                  <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    {formatAmmanDateTime(step.timestamp)}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {step.state === "upcoming" ? "Pending" : "—"}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
