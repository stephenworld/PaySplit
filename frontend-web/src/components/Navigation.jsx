import { useState } from "react";
import { Link } from "react-router";
import logo from "../assets/logo.png";
import { useAuth } from "../context/AuthContext";
import Button from "./Button";
import { ArrowRight } from "./Svg";

const navLinks = [
  { label: "About PaySplit", href: "#about" },
  { label: "Blog", href: "#blog" },
  { label: "Contact", href: "#contact" },
];

export default function Navigation({ onOpenAuth }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();

  return (
    <nav className="relative z-30 font-[Inter] text-white py-6 sm:py-8">
      <div className="flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <a href="/" className="flex items-center gap-2.5 sm:gap-3 shrink-0 md:flex-1">
          <img
            src={logo}
            alt="PaySplit Logo"
            className="h-7 w-7 sm:h-8 sm:w-8 object-contain"
          />
          <span className="text-lg sm:text-xl font-semibold tracking-tight">
            Paysplit
          </span>
        </a>

        {/* Desktop Navigation Links */}
        <ul className="hidden md:flex items-center justify-center gap-6 lg:gap-10 text-sm lg:text-base text-white/90 whitespace-nowrap">
          {navLinks.map((link) => (
            <li key={link.label}>
              <a href={link.href} className="transition hover:text-[#33A7F5]">
                {link.label}
              </a>
            </li>
          ))}
        </ul>

        {/* Desktop Action Buttons */}
        <div className="hidden md:flex items-center justify-end gap-3 lg:gap-6 text-sm lg:text-base shrink-0 md:flex-1">
          {isAuthenticated ? (
            <>
              <button
                type="button"
                onClick={logout}
                className="bg-transparent px-3 py-2 text-white/80 hover:text-white transition cursor-pointer"
              >
                Sign out
              </button>
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] hover:bg-[#2696e3] font-medium px-5 py-2.5 text-white transition"
              >
                <span>{user?.firstName ? `${user.firstName}'s Dashboard` : "Dashboard"}</span>
                <ArrowRight />
              </Link>
            </>
          ) : (
            <>
              <Button
                title="Login"
                icon={<ArrowRight />}
                onClick={() => onOpenAuth?.("login")}
                style="bg-transparent px-3 py-2 text-white/90 hover:text-white"
              />
              <Button
                title="Get Started"
                icon={<ArrowRight />}
                onClick={() => onOpenAuth?.("signup")}
                style="bg-[#33A7F5] hover:bg-[#2696e3] font-medium px-5 py-2.5"
              />
            </>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          className="md:hidden inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 p-2 text-white transition hover:bg-white/10"
        >
          {menuOpen ? (
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>
      </div>

      {/* Mobile Dropdown Drawer */}
      {menuOpen && (
        <div className="md:hidden mt-4 rounded-2xl border border-white/15 bg-[#121418]/95 backdrop-blur-md p-5 shadow-2xl">
          <ul className="flex flex-col gap-4 text-base text-white/90">
            {navLinks.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="block py-1 transition hover:text-[#33A7F5]"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-5 pt-4 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#33A7F5] hover:bg-[#2696e3] font-medium py-2.5 px-5 text-white transition"
                >
                  <span>Dashboard</span>
                  <ArrowRight />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                  className="rounded-xl border border-white/15 py-2.5 px-4 text-white hover:bg-white/5 cursor-pointer"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Button
                  title="Login"
                  icon={<ArrowRight />}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAuth?.("login");
                  }}
                  style="w-full sm:w-auto justify-center border border-white/15 py-2.5 px-4 hover:bg-white/5"
                />
                <Button
                  title="Get Started"
                  icon={<ArrowRight />}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAuth?.("signup");
                  }}
                  style="w-full sm:w-auto justify-center bg-[#33A7F5] hover:bg-[#2696e3] font-medium py-2.5 px-5"
                />
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}