export type UserRole =
  | "REQUESTER"
  | "COORDINATOR"
  | "TECHNICIAN"
  | "MANAGER"
  | "ADMIN";

export type AccountStatus = "ACTIVE" | "DEACTIVATED";

export interface AdminUser {
  user_id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: UserRole;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
  department_or_faculty: string | null;
  skill: string | null;
  current_location: string | null;
  availability: boolean | null;
}

export interface AdminRoleBreakdown {
  role: UserRole;
  total: number;
  active: number;
}

export interface AdminSummaryResponse {
  total_users: number;
  active_users: number;
  deactivated_users: number;
  total_audit_logs: number;
  logs_last_24h: number;
  system_logs: number;
  by_role: AdminRoleBreakdown[];
}

export interface AuditLogEntry {
  log_id: string;
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  record_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogActorFacet {
  user_id: string;
  full_name: string;
  role: UserRole;
}

export interface AuditLogsResponse {
  logs: AuditLogEntry[];
  total: number;
  limit: number;
  offset: number;
  facets: {
    actions: string[];
    entity_types: string[];
    actors: AuditLogActorFacet[];
  };
}

export const ROLE_OPTIONS: UserRole[] = [
  "REQUESTER",
  "COORDINATOR",
  "TECHNICIAN",
  "MANAGER",
  "ADMIN",
];

export const ROLE_LABELS: Record<UserRole, string> = {
  REQUESTER: "Requester",
  COORDINATOR: "Coordinator",
  TECHNICIAN: "Technician",
  MANAGER: "Facility Manager",
  ADMIN: "Administrator",
};

export const ROLE_STYLES: Record<UserRole, string> = {
  REQUESTER: "bg-slate-100 text-slate-700",
  COORDINATOR: "bg-indigo-50 text-indigo-700",
  TECHNICIAN: "bg-sky-50 text-sky-700",
  MANAGER: "bg-amber-50 text-amber-800",
  ADMIN: "bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-200",
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  ACTIVE: "Active",
  DEACTIVATED: "Deactivated",
};

export const ACCOUNT_STATUS_STYLES: Record<AccountStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700",
  DEACTIVATED: "bg-red-50 text-red-700",
};
