import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { Eye, EyeOff, Loader2, Lock, Phone, User, X } from "lucide-react";
import { api } from "../lib/api"; // keep your existing api import path

export interface ProfileUser {
  user_id: string;
  full_name: string;
  email: string;
  phone_number?: string | null;
  role: string;
  account_status?: string;
  department_or_faculty?: string | null;
  skill?: string | null;
  current_location?: string | null;
  availability?: boolean | null;
}

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (user: ProfileUser) => void;
}

export function ProfileModal({
  isOpen,
  onClose,
  onUpdated,
}: ProfileModalProps) {
  if (!isOpen) return null;

  return <ProfileModalContent onClose={onClose} onUpdated={onUpdated} />;
}

interface ProfileModalContentProps {
  onClose: () => void;
  onUpdated: (user: ProfileUser) => void;
}

function ProfileModalContent({ onClose, onUpdated }: ProfileModalContentProps) {
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;

    api
      .get<{ user: ProfileUser }>("/api/auth/profile")
      .then((res) => {
        if (cancelled) return;
        const u = res.data.user;
        setProfile(u);
        setFullName(u.full_name ?? "");
        setPhoneNumber(u.phone_number ?? "");
      })
      .catch((err) => {
        if (cancelled) return;
        if (
          axios.isAxiosError(err) &&
          typeof err.response?.data?.error === "string"
        ) {
          setError(err.response.data.error);
        } else {
          setError("Unable to load your profile. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [saving, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const trimmedName = fullName.trim();
    const trimmedPhone = phoneNumber.trim();

    if (!trimmedName || trimmedName.length > 120) {
      setError("Full name is required and must be 120 characters or fewer.");
      return;
    }
    if (trimmedPhone.length > 30) {
      setError("Phone number must be 30 characters or fewer.");
      return;
    }
    if (!currentPassword) {
      setError("Please enter your current password to save changes.");
      return;
    }
    if (newPassword && newPassword.trim().length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, string> = {
        current_password: currentPassword,
        full_name: trimmedName,
        phone_number: trimmedPhone,
      };
      if (newPassword) payload.new_password = newPassword;

      const res = await api.patch<{ user: ProfileUser; message: string }>(
        "/api/auth/profile",
        payload,
      );

      setProfile((prev) =>
        prev ? { ...prev, ...res.data.user } : res.data.user,
      );
      setFullName(res.data.user.full_name ?? "");
      setPhoneNumber(res.data.user.phone_number ?? "");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(res.data.message || "Profile updated successfully.");
      onUpdated(res.data.user);
    } catch (err) {
      if (
        axios.isAxiosError(err) &&
        typeof err.response?.data?.error === "string"
      ) {
        setError(err.response.data.error);
      } else {
        setError("Unable to update profile. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="profile-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              My Profile
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Update your details or password. Current password is required to
              save.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close profile dialog"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingProfile ? (
          <div className="flex items-center justify-center gap-2 px-6 py-12 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading profile...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
            {/* Read-only account identity */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Email
                </label>
                <div className="truncate rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {profile?.email ?? "—"}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Role
                </label>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm capitalize text-slate-600">
                  {profile?.role?.replace(/_/g, " ").toLowerCase() ?? "—"}
                </div>
              </div>
            </div>

            {profile?.department_or_faculty && (
              <p className="text-xs text-slate-500">
                Faculty / Unit:{" "}
                <span className="font-medium text-slate-700">
                  {profile.department_or_faculty}
                </span>
              </p>
            )}
            {profile?.skill && (
              <p className="text-xs text-slate-500">
                Specialty:{" "}
                <span className="font-medium text-slate-700">
                  {profile.skill}
                </span>
                {profile.current_location
                  ? ` · ${profile.current_location}`
                  : ""}
              </p>
            )}

            {/* Editable details */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-full-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute inset-y-0 left-3 my-auto h-4 w-4 text-slate-400" />
                  <input
                    id="profile-full-name"
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Phone (optional)
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute inset-y-0 left-3 my-auto h-4 w-4 text-slate-400" />
                  <input
                    id="profile-phone"
                    type="tel"
                    maxLength={30}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="079xxxxxxx"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                  />
                </div>
              </div>
            </div>

            {/* Password section */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div>
                <label
                  htmlFor="profile-current-password"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Current Password <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute inset-y-0 left-3 my-auto h-4 w-4 text-slate-400" />
                  <input
                    id="profile-current-password"
                    type={showCurrentPw ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Required to confirm changes"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-9 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((prev) => !prev)}
                    aria-label={
                      showCurrentPw
                        ? "Hide current password"
                        : "Show current password"
                    }
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                  >
                    {showCurrentPw ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-new-password"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    New Password (optional)
                  </label>
                  <div className="relative">
                    <input
                      id="profile-new-password"
                      type={showNewPw ? "text" : "password"}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((prev) => !prev)}
                      aria-label={
                        showNewPw ? "Hide new password" : "Show new password"
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                    >
                      {showNewPw ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-confirm-password"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="profile-confirm-password"
                    type={showNewPw ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {error}
              </div>
            )}

            {success && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              >
                {success}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Changes"
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
