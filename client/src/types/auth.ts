export type UserRole =
  | "REQUESTER"
  | "COORDINATOR"
  | "TECHNICIAN"
  | "MANAGER"
  | "ADMIN";

export interface AuthUser {
  user_id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: UserRole;
  account_status: "ACTIVE" | "DEACTIVATED";
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "REQUESTER":
      return "/requester";
    case "COORDINATOR":
      return "/coordinator";
    case "TECHNICIAN":
      return "/technician";
    case "MANAGER":
      return "/manager";
    case "ADMIN":
      return "/admin";
  }
}
