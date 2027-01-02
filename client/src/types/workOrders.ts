import type { PhotoEvidence } from "./photos";
import type { RequestStatus, UrgencyLevel } from "./requests";

export type WorkOrderStatus =
  | "OPEN"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "PENDING_VERIFICATION"
  | "CLOSED"
  | "CANCELLED";

export interface CoordinatorRequest {
  request_id: string;
  request_code: string;
  requester_id: string;
  requester_name: string;
  requester_email: string;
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
  work_order_status: WorkOrderStatus | null;
  technician_id: string | null;
  technician_name: string | null;
  due_date: string | null;
  issue_photos?: PhotoEvidence[];
  completion_photos?: PhotoEvidence[];
}

export interface Technician {
  user_id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  skill: string;
  current_location: string | null;
  availability: boolean;
  active_job_count: number;
}

export interface EscalationAlert {
  alert_id: string;
  request_id: string | null;
  request_code: string | null;
  work_order_id: string | null;
  work_order_code: string | null;
  reason: string;
  severity: UrgencyLevel;
  is_cleared: boolean;
  created_at: string;
}

export interface WorkOrder {
  work_order_id: string;
  work_order_code: string;
  request_id: string;
  request_code: string;
  issue_type: string;
  description: string;
  building_code: string;
  building_name: string;
  room_number: string;
  asset_name: string | null;
  coordinator_id: string;
  coordinator_name: string;
  technician_id: string | null;
  technician_name: string | null;
  urgency_level: UrgencyLevel;
  status: WorkOrderStatus;
  due_date: string | null;
  repair_notes: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  issue_photos?: PhotoEvidence[];
  completion_photos?: PhotoEvidence[];
}

export type ModalAction =
  | { type: "REVIEW"; request: CoordinatorRequest }
  | { type: "REJECT"; request: CoordinatorRequest }
  | { type: "CREATE_WO"; request: CoordinatorRequest }
  | { type: "ASSIGN"; workOrder: WorkOrder };

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  OPEN: "Open",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  PENDING_VERIFICATION: "Pending Verification",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
};

export const WORK_ORDER_STATUS_STYLES: Record<WorkOrderStatus, string> = {
  OPEN: "bg-slate-100 text-slate-700",
  ASSIGNED: "bg-sky-50 text-sky-700",
  IN_PROGRESS: "bg-amber-50 text-amber-800",
  PENDING_VERIFICATION: "bg-purple-50 text-purple-700",
  CLOSED: "bg-emerald-50 text-emerald-700",
  CANCELLED: "bg-red-50 text-red-700",
};
