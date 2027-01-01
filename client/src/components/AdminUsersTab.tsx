import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { Pencil, Plus, Search, UserCheck, Users, UserX, X } from "lucide-react";
import { api } from "../lib/api";
import { formatAmmanDateTime } from "../types/requests";
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_STYLES,
  ROLE_LABELS,
  ROLE_OPTIONS,
  ROLE_STYLES,
} from "../types/admin";
import type {
  AccountStatus,
  AdminRoleBreakdown,
  AdminUser,
  UserRole,
} from "../types/admin";

function getApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

interface UserModalProps {
  mode: "CREATE" | "EDIT";
  user: AdminUser | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

function AdminUserModal({ mode, user, onClose, onSaved }: UserModalProps) {
  const isEdit = mode === "EDIT" && user !== null;

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "REQUESTER");
  const [password, setPassword] = useState("");

  // Role subtype fields
  const [department, setDepartment] = useState(
    user?.department_or_faculty ?? "",
  );
  const [skill, setSkill] = useState(user?.skill ?? "");
  const [currentLocation, setCurrentLocation] = useState(
    user?.current_location ?? "",
  );
  const [availability, setAvailability] = useState(user?.availability ?? true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setError("Full name is required.");
      return;
    }

    if (!trimmedEmail) {
      setError("Email address is required.");
      return;
    }

    if (!isEdit && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (isEdit && password.length > 0 && password.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    if (role === "REQUESTER" && !department.trim()) {
      setError("Department or faculty is required for requesters.");
      return;
    }

    if (role === "TECHNICIAN" && !skill.trim()) {
      setError("Skill specialty is required for technicians.");
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && user) {
        const payload: Record<string, unknown> = {
          full_name: trimmedName,
          email: trimmedEmail,
          phone_number: phoneNumber.trim() || null,
        };

        if (password.length > 0) {
          payload.password = password;
        }

        if (user.role === "REQUESTER") {
          payload.department_or_faculty = department.trim();
        } else if (user.role === "TECHNICIAN") {
          payload.skill = skill.trim();
          payload.current_location = currentLocation.trim() || null;
          payload.availability = availability;
        }

        await api.patch(`/api/admin/users/${user.user_id}`, payload);
        await onSaved(
          `Updated account "${trimmedName}"${password.length > 0 ? " and reset password" : ""}.`,
        );
      } else {
        const payload: Record<string, unknown> = {
          full_name: trimmedName,
          email: trimmedEmail,
          phone_number: phoneNumber.trim() || null,
          password,
          role,
        };

        if (role === "REQUESTER") {
          payload.department_or_faculty = department.trim();
        } else if (role === "TECHNICIAN") {
          payload.skill = skill.trim();
          payload.current_location = currentLocation.trim() || null;
          payload.availability = availability;
        }

        await api.post("/api/admin/users", payload);
        await onSaved(
          `Created ${ROLE_LABELS[role].toLowerCase()} account for "${trimmedName}".`,
        );
      }
    } catch (err) {
      setError(
        getApiError(
          err,
          isEdit
            ? "Unable to update user account."
            : "Unable to create user account.",
        ),
      );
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
        aria-labelledby="admin-user-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id="admin-user-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {isEdit ? `Edit User — ${user.full_name}` : "Create User Account"}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {isEdit
                ? "Update profile details, role-specific attributes, or reset password."
                : "Provision a new CampusOps account and its role subtype record."}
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="user-full-name"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Full Name
              </label>
              <input
                id="user-full-name"
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Layla Mansour"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="user-email"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="user-email"
                type="email"
                required
                maxLength={150}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@campusops.edu"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="user-phone"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Phone (optional)
              </label>
              <input
                id="user-phone"
                type="text"
                maxLength={30}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="0790000000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="user-role"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Role
              </label>
              <select
                id="user-role"
                value={role}
                disabled={isEdit}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {ROLE_LABELS[option]}
                  </option>
                ))}
              </select>
              {isEdit && (
                <p className="mt-1 text-xs text-slate-500">
                  Roles are fixed to preserve ticket and work-order history.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="user-password"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                {isEdit ? "New Password (optional)" : "Password"}
              </label>
              <input
                id="user-password"
                type="password"
                required={!isEdit}
                minLength={isEdit ? undefined : 8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  isEdit ? "Leave blank to keep" : "Min. 8 characters"
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>
          </div>

          {role === "REQUESTER" && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label
                htmlFor="user-department"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Department / Faculty
              </label>
              <input
                id="user-department"
                type="text"
                required
                maxLength={120}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g., King Abdullah II School of IT"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>
          )}

          {role === "TECHNICIAN" && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <label
                  htmlFor="tech-skill"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Skill Specialty
                </label>
                <input
                  id="tech-skill"
                  type="text"
                  required
                  maxLength={100}
                  value={skill}
                  onChange={(e) => setSkill(e.target.value)}
                  placeholder="e.g., Electrical & HVAC"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="tech-location"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Current Location (optional)
                </label>
                <input
                  id="tech-location"
                  type="text"
                  maxLength={120}
                  value={currentLocation}
                  onChange={(e) => setCurrentLocation(e.target.value)}
                  placeholder="e.g., Engineering Building"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={availability}
                  onChange={(e) => setAvailability(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Available for assignment
              </label>
            </div>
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
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Create Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AdminUsersTabProps {
  users: AdminUser[];
  roleBreakdown: AdminRoleBreakdown[];
  currentUserId: string;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

export function AdminUsersTab({
  users,
  roleBreakdown,
  currentUserId,
  onRefresh,
  onNotice,
}: AdminUsersTabProps) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [modalMode, setModalMode] = useState<"CREATE" | "EDIT" | null>(null);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const normalizedSearch = search.trim().toLowerCase();
  const visibleUsers = users.filter((user) => {
    if (roleFilter !== "ALL" && user.role !== roleFilter) return false;
    if (statusFilter !== "ALL" && user.account_status !== statusFilter) {
      return false;
    }
    if (normalizedSearch) {
      const hay = `${user.full_name} ${user.email}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });

  async function handleToggleStatus(target: AdminUser) {
    const nextStatus: AccountStatus =
      target.account_status === "ACTIVE" ? "DEACTIVATED" : "ACTIVE";

    setError("");
    setBusyId(target.user_id);
    try {
      await api.patch(`/api/admin/users/${target.user_id}/status`, {
        account_status: nextStatus,
      });
      await onRefresh();
      onNotice(
        nextStatus === "DEACTIVATED"
          ? `Deactivated account for ${target.full_name}.`
          : `Reactivated account for ${target.full_name}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to change account status."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleModalSaved(message: string) {
    setModalMode(null);
    setEditingUser(null);
    await onRefresh();
    onNotice(message);
  }

  return (
    <div className="space-y-4">
      {roleBreakdown.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {roleBreakdown.map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() =>
                setRoleFilter((prev) =>
                  prev === item.role ? "ALL" : item.role,
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
                roleFilter === item.role
                  ? "bg-slate-900 text-white ring-slate-900"
                  : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              <span>{ROLE_LABELS[item.role]}</span>
              <span
                className={
                  roleFilter === item.role ? "text-slate-300" : "text-slate-500"
                }
              >
                {item.active}/{item.total}
              </span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-slate-600" />
            <h2 className="text-base font-semibold text-slate-900">
              User Accounts ({visibleUsers.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                aria-label="Search users"
                className="w-48 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm outline-none focus:border-slate-900 sm:w-56"
              />
            </div>

            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
            >
              <option value="ALL">All roles</option>
              {ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABELS[option]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-900"
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="DEACTIVATED">Deactivated</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setError("");
                setEditingUser(null);
                setModalMode("CREATE");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              New User
            </button>
          </div>
        </div>

        {visibleUsers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No user accounts match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Role Details</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated (Amman)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleUsers.map((user) => {
                  const isSelf = user.user_id === currentUserId;
                  const isActive = user.account_status === "ACTIVE";

                  return (
                    <tr key={user.user_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {user.full_name}
                          {isSelf && (
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                              You
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          {user.email}
                          {user.phone_number ? ` · ${user.phone_number}` : ""}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_STYLES[user.role]}`}
                        >
                          {ROLE_LABELS[user.role]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {user.role === "REQUESTER" ? (
                          user.department_or_faculty || "—"
                        ) : user.role === "TECHNICIAN" ? (
                          <div>
                            <p className="font-medium text-slate-700">
                              {user.skill || "—"}
                            </p>
                            <p>
                              {user.current_location || "No location set"} ·{" "}
                              <span
                                className={
                                  user.availability
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                                }
                              >
                                {user.availability
                                  ? "Available"
                                  : "Unavailable"}
                              </span>
                            </p>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${ACCOUNT_STATUS_STYLES[user.account_status]}`}
                        >
                          {ACCOUNT_STATUS_LABELS[user.account_status]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatAmmanDateTime(user.updated_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setError("");
                              setEditingUser(user);
                              setModalMode("EDIT");
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={busyId !== null || (isSelf && isActive)}
                            title={
                              isSelf && isActive
                                ? "You cannot deactivate your own account"
                                : undefined
                            }
                            onClick={() => handleToggleStatus(user)}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                              isActive
                                ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                                : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {isActive ? (
                              <>
                                <UserX className="h-3 w-3" />
                                {busyId === user.user_id ? "..." : "Deactivate"}
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3" />
                                {busyId === user.user_id ? "..." : "Activate"}
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalMode !== null && (
        <AdminUserModal
          key={editingUser ? editingUser.user_id : "create-new-user"}
          mode={modalMode}
          user={editingUser}
          onClose={() => {
            setModalMode(null);
            setEditingUser(null);
          }}
          onSaved={handleModalSaved}
        />
      )}
    </div>
  );
}
