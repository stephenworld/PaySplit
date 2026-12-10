import ReactDOM from "react-dom/client";
import { StrictMode } from "react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { AuthProvider } from "./context/AuthContext.jsx";
import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";
import RouteFallback from "./components/RouteFallback.jsx";
import LandingPage from "./pages/landing-page/page.jsx";
import Dashboard from "./pages/dashboard/page.jsx";
import DashboardHome from "./pages/dashboard/home/page.jsx";
import Onboarding from "./pages/dashboard/onboarding/page.jsx";
import Transactions from "./pages/dashboard/transaction/page.jsx";
import Destinations from "./pages/dashboard/destinations/page.jsx";
import SplitRules from "./pages/dashboard/split-rules/page.jsx";
import Profile from "./pages/dashboard/profile-settings/page.jsx";
import Analytics from "./pages/dashboard/analytics/page.jsx";

const router = createBrowserRouter([
  {
    Component: LandingPage,
    path: "/",
    errorElement: <RouteFallback />,
  },
  {
    element: (
      <ProtectedRoute>
        <Dashboard />
      </ProtectedRoute>
    ),
    path: "dashboard",
    errorElement: <RouteFallback />,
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
]);

const root = document.getElementById("root");
ReactDOM.createRoot(root).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
