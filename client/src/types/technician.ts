import type { PhotoEvidence } from "./photos";
import type { UrgencyLevel } from "./requests";
import type { WorkOrderStatus } from "./workOrders";

export type TaskStepType =
  | "INSPECTION"
  | "PART_APPROVAL"
  | "REQUESTER_CONFIRMATION"
  | "SAFETY_CHECK"
  | "OTHER";

export interface TaskStep {
  step_id: string;
  work_order_id: string;
  step_type: TaskStepType;
  completion_status: boolean;
  notes: string | null;
  completed_at: string | null;
}

export interface PartUsage {
  usage_id: string;
  work_order_id: string;
  part_id: string;
  part_code: string | null;
  part_name: string;
  quantity_reserved: number;
  quantity_used: number;
  needs_purchase_approval: boolean;
  updated_at: string;
}

export interface SparePart {
  part_id: string;
  part_code: string | null;
  part_name: string;
  quantity_in_stock: number;
  minimum_threshold: number;
  updated_at: string;
}

export interface TechnicianProfile {
  skill: string;
  current_location: string | null;
  availability: boolean;
}

export interface TechnicianWorkOrder {
  work_order_id: string;
  work_order_code: string;
  request_id: string;
  request_code: string;
  issue_type: string;
  description: string;
  preferred_contact: string;
  requester_name: string;
  building_code: string;
  building_name: string;
  room_number: string;
  asset_name: string | null;
  coordinator_name: string;
  urgency_level: UrgencyLevel;
  status: WorkOrderStatus;
  due_date: string | null;
  repair_notes: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  task_steps: TaskStep[];
  part_usage: PartUsage[];
  issue_photos?: PhotoEvidence[];
  completion_photos?: PhotoEvidence[];
}

export interface TechnicianDashboardResponse {
  profile: TechnicianProfile | null;
  work_orders: TechnicianWorkOrder[];
}

export const TASK_STEP_OPTIONS: TaskStepType[] = [
  "INSPECTION",
  "SAFETY_CHECK",
  "PART_APPROVAL",
  "REQUESTER_CONFIRMATION",
  "OTHER",
];

export const TASK_STEP_LABELS: Record<TaskStepType, string> = {
  INSPECTION: "Inspection",
  PART_APPROVAL: "Part Approval",
  REQUESTER_CONFIRMATION: "Requester Confirmation",
  SAFETY_CHECK: "Safety Check",
  OTHER: "Other",
};
