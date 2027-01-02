import type { PhotoEvidence } from "./photos";

export type UrgencyLevel = "LOW" | "MEDIUM" | "HIGH" | "SAFETY_CRITICAL";

export type RequestStatus =
  | "SUBMITTED"
  | "REVIEWED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "PENDING_VERIFICATION"
  | "CLOSED"
  | "REJECTED";

export interface Building {
  building_id: string;
  building_code: string;
  building_name: string;
}

export interface Room {
  room_id: string;
  building_id: string;
  room_number: string;
  floor: string | null;
  room_type: string;
}

export interface Asset {
  asset_id: string;
  room_id: string;
  asset_name: string;
  category: string;
  condition: string;
}

export interface LocationsResponse {
  buildings: Building[];
  rooms: Room[];
  assets: Asset[];
}

export interface ServiceRequest {
  request_id: string;
  request_code: string;
  issue_type: string;
  description: string;
  preferred_contact: string;
  urgency_level: UrgencyLevel;
  status: RequestStatus;
  rejection_reason: string | null;
  submitted_at: string;
  updated_at: string;
  building_code: string;
  building_name: string;
  room_id: string;
  room_number: string;
  asset_id: string | null;
  asset_name: string | null;
  work_order_id: string | null;
  work_order_code: string | null;
  work_order_status: string | null;
  repair_notes: string | null;
  completed_at: string | null;
  technician_name: string | null;
  feedback_id: string | null;
  feedback_confirmed: boolean | null;
  feedback_rating: number | null;
  feedback_comment: string | null;
  feedback_submitted_at: string | null;
  issue_photos?: PhotoEvidence[];
  completion_photos?: PhotoEvidence[];
}

export interface CreateRequestPayload {
  room_id: string;
  asset_id: string | null;
  issue_type: string;
  description: string;
  preferred_contact: string;
  urgency_level: UrgencyLevel;
}

export const ISSUE_TYPE_OPTIONS = [
  "Electrical",
  "HVAC",
  "Lighting",
  "Plumbing",
  "AV Equipment",
  "Elevator",
  "Furniture",
  "Other",
] as const;

export const URGENCY_LABELS: Record<UrgencyLevel, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  SAFETY_CRITICAL: "Safety Critical",
};

export const URGENCY_STYLES: Record<UrgencyLevel, string> = {
  LOW: "bg-slate-100 text-slate-700",
  MEDIUM: "bg-amber-50 text-amber-800",
  HIGH: "bg-orange-50 text-orange-800",
  SAFETY_CRITICAL: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
};

export const STATUS_LABELS: Record<RequestStatus, string> = {
  SUBMITTED: "Submitted",
  REVIEWED: "Reviewed",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  PENDING_VERIFICATION: "Pending Verification",
  CLOSED: "Closed",
  REJECTED: "Rejected",
};

export const STATUS_STYLES: Record<RequestStatus, string> = {
  SUBMITTED: "bg-slate-100 text-slate-700",
  REVIEWED: "bg-amber-50 text-amber-800",
  ASSIGNED: "bg-indigo-50 text-indigo-700",
  IN_PROGRESS: "bg-blue-50 text-blue-700",
  PENDING_VERIFICATION: "bg-teal-50 text-teal-700",
  CLOSED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-rose-50 text-rose-700",
};

export function formatAmmanDateTime(isoString: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Amman",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(isoString));
}
