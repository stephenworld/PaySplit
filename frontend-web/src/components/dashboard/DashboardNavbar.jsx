import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import logo from "../../assets/logo.png";

const DASHBOARD_LINKS = [
  { label: "Dashboard", to: "/dashboard", end: true },
  { label: "Transactions", to: "/dashboard/transactions" },
  { label: "Destination", to: "/dashboard/destinations" },
  { label: "Split Rules", to: "/dashboard/split-rules" },
];

/**
 * Shared top navigation bar for all /dashboard pages.
 */
export default function DashboardNavbar({
  user,
  onOpenSearch,
  onLogout,
  notificationCount = 0,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await onLogout?.();
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#EAECF0] bg-white font-[Inter]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        {/* Brand */}
        <Link to="/dashboard" className="flex items-center gap-2.5 shrink-0 md:flex-1">
          <img
            src={logo}
            alt="PaySplit logo"
            className="h-7 w-7 object-contain"
          />
          <span className="text-base sm:text-lg font-semibold tracking-tight text-[#101828]">
            Paysplit
          </span>
        </Link>

        {/* Center Navigation Tabs */}
        <nav aria-label="Dashboard navigation" className="hidden md:flex h-full items-center gap-7 lg:gap-9">
          {DASHBOARD_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `inline-flex h-full items-center border-b-2 text-sm transition whitespace-nowrap ${
                  isActive
                    ? "border-[#33A7F5] font-medium text-[#101828]"
                    : "border-transparent text-[#667085] hover:text-[#101828]"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center justify-end gap-2 sm:gap-2.5 md:flex-1">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search dashboard"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
          </button>

          <Link
            to="/dashboard/onboarding"
            aria-label="Notifications"
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5]"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
            {notificationCount > 0 && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#33A7F5]" />
            )}
          </Link>

          <Link
            to="/dashboard/profile"
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-2.5 py-1.5 text-sm font-medium text-[#101828] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5]"
          >
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.firstName}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1D2939] text-[11px] font-semibold text-white">
                {user?.avatarInitials || "PS"}
              </span>
            )}
            <span className="hidden sm:inline">{user?.firstName || "Account"}</span>
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="hidden sm:inline-flex h-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#667085] transition hover:bg-gray-50 hover:text-[#101828] cursor-pointer"
          >
            Sign out
          </button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle dashboard navigation"
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAECF0] text-[#344054] hover:bg-gray-50"
          >
            {mobileMenuOpen ? (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile dashboard navigation"
          className="md:hidden border-t border-[#EAECF0] bg-white px-4 py-3"
        >
          <ul className="flex flex-col gap-1">
            {DASHBOARD_LINKS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-xl px-3 py-2 text-sm transition ${
                      isActive
                        ? "bg-[#EFF8FF] font-medium text-[#0B5A91]"
                        : "text-[#667085] hover:bg-gray-50 hover:text-[#101828]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleSignOut();
                }}
                className="w-full rounded-xl px-3 py-2 text-left text-sm text-[#B42318] hover:bg-red-50"
              >
                Sign out
              </button>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
