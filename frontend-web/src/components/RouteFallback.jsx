import { Link, isRouteErrorResponse, useRouteError } from "react-router";

/**
 * Shared fallback screen for unmatched routes (404) and unexpected router errors.
 */
export default function RouteFallback({ notFound = false }) {
  const error = useRouteError();
  const is404 =
    notFound || (isRouteErrorResponse(error) && error.status === 404);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F9FAFB] px-5 font-[Inter]">
      <div className="w-full max-w-md rounded-2xl border border-[#EAECF0] bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#33A7F5]">
          {is404 ? "404 — Page Not Found" : "Unexpected Error"}
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-[#101828]">
          {is404 ? "We couldn't find that page" : "Something went wrong"}
        </h1>
        <p className="mt-2 text-sm text-[#667085]">
          {is404
            ? "The page you requested may have moved or does not exist."
            : "Please refresh the page or return to the home screen."}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50"
          >
            Back to Home
          </Link>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3]"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
