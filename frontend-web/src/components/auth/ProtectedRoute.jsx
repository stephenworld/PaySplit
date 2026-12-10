import { Navigate, useLocation } from "react-router";
import { useAuth } from "../../context/AuthContext";

/**
 * Guards authenticated routes, preserving target path and restoring sessions cleanly.
 */
export default function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading, sessionExpired } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F9FAFB] font-[Inter]">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#33A7F5] border-t-transparent" />
          <p className="text-sm text-[#667085]">Restoring your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const expiredParam = sessionExpired ? "&reason=expired" : "";
    return (
      <Navigate
        to={`/?auth=login&next=${encodeURIComponent(location.pathname)}${expiredParam}`}
        replace
      />
    );
  }

  return children;
}
