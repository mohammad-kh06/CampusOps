import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/theme-context";

interface ThemeToggleProps {
  floating?: boolean;
  className?: string;
}

export function ThemeToggle({
  floating = false,
  className = "",
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`inline-flex items-center gap-1.5 border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 ${
        floating
          ? "fixed bottom-5 right-5 z-50 rounded-full px-3.5 py-2 shadow-sm"
          : "rounded-lg px-3 py-1.5"
      } ${className}`}
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-amber-500" />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-slate-600" />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}
