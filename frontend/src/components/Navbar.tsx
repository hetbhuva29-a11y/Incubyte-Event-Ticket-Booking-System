import { LogOut, Shield, Ticket } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";

export function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
      isActive
        ? "bg-zinc-900 text-white"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
    }`;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-zinc-200 bg-[#F7F6F2]/95 backdrop-blur">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6"
      >
        <div className="flex items-center gap-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-zinc-950"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white">
              <Ticket className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>StagePass</span>
          </Link>

          <div className="flex items-center gap-1">
            <NavLink to="/" end className={linkClass}>
              Events
            </NavLink>

            {isAuthenticated && (
              <NavLink to="/bookings" className={linkClass}>
                My Bookings
              </NavLink>
            )}

            <NavLink to="/admin" className={linkClass}>
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Admin Panel
              </span>
            </NavLink>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {isAuthenticated ? (
            <>
              <span className="hidden text-sm text-zinc-600 md:inline">
                {user?.full_name}
                {isAdmin && (
                  <span className="ml-2 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
