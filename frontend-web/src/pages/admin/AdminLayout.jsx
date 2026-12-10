import { useState } from "react";
import { Outlet, useNavigate } from "react-router";
import AdminNavbar from "../../components/admin/AdminNavbar";
import { useAuth } from "../../context/AuthContext";

/**
 * Shared layout shell for all authenticated /admin screens.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [flaggedCount, setFlaggedCount] = useState(0);
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-[Inter] text-[#101828]">
      <AdminNavbar
        adminUser={user}
        badgeCount={flaggedCount}
        onLogout={logout}
        onOpenSearch={() => {
          const input = document.querySelector('input[type="search"]');
          if (input) {
            input.focus();
          } else {
            navigate("/admin/users");
          }
        }}
      />

      <main className="pb-24 md:pb-10">
        <Outlet context={{ adminUser: user, setFlaggedCount }} />
      </main>
    </div>
  );
}
