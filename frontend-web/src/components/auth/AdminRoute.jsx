import { Navigate, useLocation } from "react-router";
import { useAuth } from "../../context/AuthContext";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

/**
 * Guards /admin routes against unauthenticated and non-admin users.
 */
export default function AdminRoute({ children }) {
  const { user, isAuthenticated, isLoading, sessionExpired } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F9FAFB] font-[Inter]">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#33A7F5] border-t-transparent" />
          <p className="text-sm text-[#667085]">Verifying admin session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const expiredParam = sessionExpired ? "&reason=expired" : "";
    return (
      <Navigate
        to={`/admin/login?next=${encodeURIComponent(location.pathname)}${expiredParam}`}
        replace
      />
    );
  }

  if (!ADMIN_ROLES.has(user?.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
