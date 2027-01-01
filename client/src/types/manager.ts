import type { RequestStatus, UrgencyLevel } from "./requests";
import type { WorkOrderStatus } from "./workOrders";

export interface ManagerReportSummary {
  total_requests: number;
  open_requests: number;
  closed_requests: number;
  rejected_requests: number;
  open_critical_requests: number;
  total_work_orders: number;
  active_work_orders: number;
  avg_rating: number | null;
  rating_count: number;
  avg_resolution_hours: number | null;
  active_alerts: number;
  pending_purchase_approvals: number;
  low_stock_parts: number;
  active_schedules: number;
  overdue_schedules: number;
}

export interface ManagerReportsResponse {
  summary: ManagerReportSummary;
  requests_by_status: { status: RequestStatus; count: number }[];
  requests_by_urgency: { urgency_level: UrgencyLevel; count: number }[];
  requests_by_building: {
    building_code: string;
    building_name: string;
    count: number;
  }[];
  top_issue_types: { issue_type: string; count: number }[];
  technician_performance: {
    user_id: string;
    full_name: string;
    skill: string;
    active_jobs: number;
    pending_verification: number;
    closed_jobs: number;
    avg_rating: number | null;
  }[];
}

export interface ManagerSparePart {
  part_id: string;
  part_code: string | null;
  part_name: string;
  quantity_in_stock: number;
  minimum_threshold: number;
  updated_at: string;
  total_reserved: number;
  total_used: number;
  pending_approval_count: number;
}

export interface PurchaseApproval {
  usage_id: string;
  work_order_id: string;
  work_order_code: string;
  work_order_status: WorkOrderStatus;
  request_code: string;
  issue_type: string;
  technician_name: string | null;
  part_id: string;
  part_code: string | null;
  part_name: string;
  quantity_in_stock: number;
  minimum_threshold: number;
  quantity_reserved: number;
  quantity_used: number;
  updated_at: string;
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
  cleared_at: string | null;
}

export interface ManagerAsset {
  asset_id: string;
  room_id: string;
  room_number: string;
  building_code: string;
  building_name: string;
  asset_name: string;
  category: string;
  condition: string;
  warranty_expiry: string | null;
  is_active: boolean;
  active_schedule_count: number;
}

export interface MaintenanceSchedule {
  schedule_id: string;
  asset_id: string;
  asset_name: string;
  category: string;
  condition: string;
  room_number: string;
  building_code: string;
  building_name: string;
  created_by: string;
  created_by_name: string;
  frequency: string;
  next_checkup_date: string;
  notes: string | null;
  is_paused: boolean;
  created_at: string;
  is_overdue: boolean;
}

export const ASSET_CONDITION_OPTIONS = [
  "EXCELLENT",
  "GOOD",
  "FAIR",
  "POOR",
  "NEEDS_REPAIR",
] as const;

export const SCHEDULE_FREQUENCY_OPTIONS = [
  "Weekly",
  "Bi-weekly",
  "Monthly",
  "Quarterly",
  "Semi-Annual",
  "Annual",
] as const;
