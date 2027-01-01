import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import {
  Building2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/auth-context";
import { getRoleHomePath } from "../types/auth";
import { ThemeToggle } from "../components/ThemeToggle";

const DEMO_PASSWORD = "CampusOps123!";

const DEMO_ACCOUNTS = [
  { role: "Requester", email: "t.mansour@ju.edu.jo", dot: "bg-blue-500" },
  { role: "Coordinator", email: "l.haddad@ju.edu.jo", dot: "bg-indigo-500" },
  { role: "Technician", email: "o.alzoubi@ju.edu.jo", dot: "bg-amber-500" },
  { role: "Manager", email: "r.qasem@ju.edu.jo", dot: "bg-teal-500" },
  { role: "Admin", email: "s.khalil@ju.edu.jo", dot: "bg-rose-500" },
] as const;

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-slate-50 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading...</span>
      </div>
    );
  }

  if (user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const loggedInUser = await login(email.trim(), password);
      navigate(getRoleHomePath(loggedInUser.role), { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = err.response?.data?.error;
        setError(
          typeof message === "string"
            ? message
            : "Unable to sign in. Please try again.",
        );
      } else {
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoAccount(demoEmail: string) {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setError("");
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10">
      {/* Subtle dot-grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(rgba(100, 116, 139, 0.32) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      <div className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5 lg:grid lg:grid-cols-12">
        {/* Left branded panel — stays dark in both light & dark modes */}
        <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:col-span-5 lg:flex">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-blue-500/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -bottom-16 h-64 w-64 rounded-full bg-teal-500/15 blur-3xl"
          />

          <div className="relative">
            <div className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-inset ring-white/15">
                <Building2 className="h-5 w-5 text-teal-400" />
              </div>
              <div>
                <p className="text-sm font-semibold tracking-tight text-white">
                  CampusOps
                </p>
                <p className="text-[11px] uppercase tracking-wider text-slate-300">
                  Facility Operations
                </p>
              </div>
            </div>

            <h2 className="mt-10 text-2xl font-semibold leading-snug tracking-tight text-white">
              Campus Maintenance &amp; Work-Order Platform
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              One workspace connecting requesters, coordinators, technicians,
              managers, and administrators from ticket submission to verified
              closure.
            </p>

            <ul className="mt-8 space-y-4">
              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400 ring-1 ring-inset ring-blue-400/25">
                  <ClipboardCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    Structured Service Requests
                  </p>
                  <p className="text-xs leading-relaxed text-slate-300">
                    Log issues by building, room, or asset with live tracking.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-400 ring-1 ring-inset ring-teal-400/25">
                  <Wrench className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    Work Orders &amp; Verification
                  </p>
                  <p className="text-xs leading-relaxed text-slate-300">
                    Assign repairs, manage spare parts, and confirm completion.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-inset ring-emerald-400/25">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    Automated Escalation Alerts
                  </p>
                  <p className="text-xs leading-relaxed text-slate-300">
                    Continuous monitoring for overdue critical tasks and
                    schedules.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <div className="relative mt-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-300">
            <span>5 role-based portals</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              UNIVERSITY OF JORDAN
            </span>
          </div>
        </section>

        {/* Right sign-in panel */}
        <section className="p-8 sm:p-10 lg:col-span-7 lg:p-12">
          {/* Compact mobile logo */}
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">CampusOps</p>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">
                Facility Operations
              </p>
            </div>
          </div>

          <div className="mb-7">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Sign in
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Enter your campus credentials to access your portal.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute inset-y-0 left-3 my-auto h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@ju.edu.jo"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute inset-y-0 left-3 my-auto h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-10 pl-9 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                "Sign in"
              )}
            </button>
          </form>

          {/* Quick-fill demo accounts */}
          <div className="mt-7 border-t border-slate-200 pt-5">
            <p className="mb-2.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              Quick fill demo account
            </p>
            <div className="flex flex-wrap gap-2">
              {DEMO_ACCOUNTS.map((account) => {
                const isSelected = email === account.email;
                return (
                  <button
                    key={account.role}
                    type="button"
                    onClick={() => fillDemoAccount(account.email)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      isSelected
                        ? "border-slate-400 bg-slate-100 text-slate-900"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${account.dot}`}
                    />
                    {account.role}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
      <ThemeToggle floating />
    </main>
  );
}
