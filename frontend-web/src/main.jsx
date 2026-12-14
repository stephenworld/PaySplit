import ReactDOM from "react-dom/client";
import { StrictMode } from "react";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";
import { AuthProvider } from "./context/AuthContext.jsx";
import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";
import RouteFallback from "./components/RouteFallback.jsx";
import ScrollToTop from "./components/ScrollToTop.jsx";
import LandingPage from "./pages/landing-page/page.jsx";
import Dashboard from "./pages/dashboard/page.jsx";
import DashboardHome from "./pages/dashboard/home/page.jsx";
import Onboarding from "./pages/dashboard/onboarding/page.jsx";
import Transactions from "./pages/dashboard/transaction/page.jsx";
import Destinations from "./pages/dashboard/destinations/page.jsx";
import SplitRules from "./pages/dashboard/split-rules/page.jsx";
import Profile from "./pages/dashboard/profile-settings/page.jsx";
import Analytics from "./pages/dashboard/analytics/page.jsx";
import AdminRoute from "./components/auth/AdminRoute.jsx";
import AdminLoginPage from "./pages/admin/AdminLoginPage.jsx";
import AdminLayout from "./pages/admin/AdminLayout.jsx";
import AdminOverviewPage from "./pages/admin/AdminOverviewPage.jsx";
import AdminUsersPage from "./pages/admin/AdminUsersPage.jsx";
import AdminUserDetailPage from "./pages/admin/AdminUserDetailPage.jsx";
import AdminTransactionsPage from "./pages/admin/AdminTransactionsPage.jsx";
import AdminDestinationsPage from "./pages/admin/AdminDestinationsPage.jsx";
import AdminAuditLogsPage from "./pages/admin/AdminAuditLogsPage.jsx";
import AdminSupportPage from "./pages/admin/AdminSupportPage.jsx";
import AdminSettingsPage from "./pages/admin/AdminSettingsPage.jsx";

const router = createBrowserRouter([
  {
    element: (
      <ScrollToTop>
        <Outlet />
      </ScrollToTop>
    ),
    errorElement: <RouteFallback />,
    children: [
      {
        Component: LandingPage,
        path: "/",
      },
      {
        path: "/admin/login",
        Component: AdminLoginPage,
      },
      {
        path: "admin",
        element: (
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        ),
        children: [
          { index: true, Component: AdminOverviewPage },
          { path: "users", Component: AdminUsersPage },
          { path: "users/:userId", Component: AdminUserDetailPage },
          { path: "transactions", Component: AdminTransactionsPage },
          { path: "destinations", Component: AdminDestinationsPage },
          { path: "support", Component: AdminSupportPage },
          { path: "audit-logs", Component: AdminAuditLogsPage },
          { path: "settings", Component: AdminSettingsPage },
        ],
      },
      {
        element: (
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        ),
        path: "dashboard",
        children: [
          { index: true, Component: DashboardHome },
          { path: "onboarding", Component: Onboarding },
          { path: "transactions", Component: Transactions },
          { path: "destinations", Component: Destinations },
          { path: "split-rules", Component: SplitRules },
          { path: "profile", Component: Profile },
          { path: "analytics", Component: Analytics },
        ],
      },
      {
        path: "*",
        element: <RouteFallback notFound />,
      },
    ],
  },
]);

const root = document.getElementById("root");
ReactDOM.createRoot(root).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
