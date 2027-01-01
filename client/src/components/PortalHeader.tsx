import { useState } from "react";
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  Layers,
  LogOut,
  ShieldCheck,
  UserCog,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ProfileModal } from "./ProfileModal";
import type { ProfileUser } from "./ProfileModal";
import { ThemeToggle } from "./ThemeToggle";

export type PortalVariant =
  | "requester"
  | "coordinator"
  | "technician"
  | "manager"
  | "admin";

interface PortalMeta {
  tag: string;
  pillClass: string;
  avatarClass: string;
  dotClass: string;
  icon: LucideIcon;
}

const PORTAL_META: Record<PortalVariant, PortalMeta> = {
  requester: {
    tag: "Service Requests",
    pillClass: "border-blue-200 bg-blue-50 text-blue-700",
    avatarClass: "border-blue-200 bg-blue-50 text-blue-700",
    dotClass: "bg-blue-500",
    icon: ClipboardCheck,
  },
  coordinator: {
    tag: "Triage & Dispatch",
    pillClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
    avatarClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
    dotClass: "bg-indigo-500",
    icon: Layers,
  },
  technician: {
    tag: "Work Orders & Repairs",
    pillClass: "border-amber-200 bg-amber-50 text-amber-800",
    avatarClass: "border-amber-200 bg-amber-50 text-amber-800",
    dotClass: "bg-amber-500",
    icon: Wrench,
  },
  manager: {
    tag: "Reports & Operations",
    pillClass: "border-teal-200 bg-teal-50 text-teal-700",
    avatarClass: "border-teal-200 bg-teal-50 text-teal-700",
    dotClass: "bg-teal-500",
    icon: BarChart3,
  },
  admin: {
    tag: "Users & System Logs",
    pillClass: "border-rose-200 bg-rose-50 text-rose-700",
    avatarClass: "border-rose-200 bg-rose-50 text-rose-700",
    dotClass: "bg-rose-500",
    icon: ShieldCheck,
  },
};

function getInitials(fullName: string): string {
  const initials = fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "U";
}

interface PortalHeaderProps {
  title: string;
  variant: PortalVariant;
  userName: string;
  userEmail: string;
  signingOut: boolean;
  onLogout: () => void;
  maxWidthClass?: string;
}

export function PortalHeader({
  title,
  variant,
  userName,
  userEmail,
  signingOut,
  onLogout,
  maxWidthClass = "max-w-7xl",
}: PortalHeaderProps) {
  const meta = PORTAL_META[variant];
  const RoleIcon = meta.icon;

  const [profileOpen, setProfileOpen] = useState(false);
  const [nameOverride, setNameOverride] = useState<{
    base: string;
    value: string;
  } | null>(null);

  const displayName =
    nameOverride && nameOverride.base === userName
      ? nameOverride.value
      : userName;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm">
        {/* Subtle brand accent bar matching LoginPage */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-blue-500 via-teal-500 to-emerald-500"
        />

        <div
          className={`mx-auto flex ${maxWidthClass} items-center justify-between gap-4 px-4 py-3.5`}
        >
          {/* Left: Brand lockup + portal badge */}
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex shrink-0 items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950 shadow-sm ring-1 ring-inset ring-white/10">
                <Building2 className="h-5 w-5 text-teal-400" />
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-semibold leading-tight tracking-tight text-slate-900">
                  CampusOps
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  Facility Ops
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-7 w-px shrink-0 bg-slate-200 sm:block"
            />

            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
                {title}
              </h1>
              <span
                className={`mt-0.5 hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${meta.pillClass}`}
              >
                <RoleIcon className="h-3 w-3" />
                {meta.tag}
              </span>
            </div>
          </div>

          {/* Right: User info, profile, theme toggle, sign out */}
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${meta.avatarClass}`}
              >
                {getInitials(displayName)}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-sm font-medium leading-tight text-slate-900">
                  {displayName}
                </p>
                <p className="text-xs leading-tight text-slate-500">
                  {userEmail}
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-6 w-px shrink-0 bg-slate-200 sm:block"
            />

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              disabled={signingOut}
              aria-label="My Profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
            >
              <UserCog className="h-4 w-4" />
              <span className="hidden sm:inline">Profile</span>
            </button>

            <ThemeToggle />

            <button
              type="button"
              onClick={onLogout}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">
                {signingOut ? "Signing out..." : "Sign out"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <ProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        onUpdated={(updated: ProfileUser) => {
          setNameOverride({ base: userName, value: updated.full_name });
        }}
      />
    </>
  );
}
