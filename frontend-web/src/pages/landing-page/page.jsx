import { useState } from "react";
import { useSearchParams } from "react-router";
import Navigation from "../../components/Navigation";
import heroLaptop from "../../assets/hero-laptop.png";
import AuthModal from "./auth/AuthModal";

export default function LandingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [authStep, setAuthStep] = useState(null);
  const nextPath = searchParams.get("next") || "/dashboard";
  const activeAuthStep = authStep ?? searchParams.get("auth");
  const sessionExpiredNotice =
    !authStep && searchParams.get("reason") === "expired"
      ? "Your session has expired. Please sign in again."
      : "";

  const handleCloseModal = () => {
    setAuthStep(null);
    if (
      searchParams.has("auth") ||
      searchParams.has("next") ||
      searchParams.has("reason")
    ) {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <section className="font-[Arimo] px-5 sm:px-[5%] min-h-screen flex flex-col justify-between overflow-x-hidden bg-[radial-gradient(31%_106%_at_67%_112%,rgba(51,167,245,0.23)_0%,rgba(51,167,245,0.172275)_45%,rgba(51,167,245,0)_100%),radial-gradient(37%_110%_at_13%_115%,rgba(51,167,245,0.31)_0%,rgba(51,167,245,0)_100%),linear-gradient(90deg,#000000_0%,#121212_100%)]">
      <Navigation onOpenAuth={(step) => setAuthStep(step)} />

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-center gap-10 sm:gap-12 lg:gap-6 pt-10 sm:pt-14 lg:pt-0">
        {/* Left Column: Headline & Store Badges */}
        <header className="lg:col-span-5 text-white z-10 lg:py-12">
          <h1 className="max-w-[330px] sm:max-w-[460px] lg:max-w-[420px] xl:max-w-[530px] text-[34px] sm:text-5xl lg:text-[44px] xl:text-[56px] 2xl:text-[60px] font-normal leading-[1.12] tracking-[-0.02em]">
            We automate salary partitions that ignite financial clarity.
          </h1>

          <div className="mt-7 sm:mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
            {/* App Store Button */}
            <a
              href="#app-store"
              className="flex items-center gap-2.5 sm:gap-3 rounded-xl border border-white/15 bg-[#16181D]/90 px-3.5 py-2 sm:px-4 sm:py-2.5 text-white transition hover:border-white/35 hover:bg-[#1E2128]"
            >
              <svg
                className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 fill-current"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.08-.52 2.72-1.3" />
              </svg>
              <div className="text-left">
                <p className="text-[10px] leading-tight text-white/75">
                  Download on the
                </p>
                <p className="text-sm sm:text-base font-medium leading-tight">
                  App Store
                </p>
              </div>
            </a>

            {/* Google Play Button */}
            <a
              href="#google-play"
              className="flex items-center gap-2.5 sm:gap-3 rounded-xl border border-white/15 bg-[#16181D]/90 px-3.5 py-2 sm:px-4 sm:py-2.5 text-white transition hover:border-white/35 hover:bg-[#1E2128]"
            >
              <svg
                className="h-5 w-5 sm:h-6 sm:w-6 shrink-0 fill-current"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M3.61 1.814L13.793 12 3.61 22.186a1.98 1.98 0 0 1-.465-1.28V3.094c0-.496.18-.949.465-1.28zm1.404-.695l11.53 6.53-2.765 2.765L5.014 1.119zm12.91 7.311l2.587 1.465c.738.418.738 1.482 0 1.9l-2.587 1.465-3.01-3.01 3.01-1.82zM5.014 22.881l8.765-9.295 2.765 2.765-11.53 6.53z" />
              </svg>
              <div className="text-left">
                <p className="text-[10px] leading-tight text-white/75">
                  Download on the
                </p>
                <p className="text-sm sm:text-base font-medium leading-tight">
                  Google play
                </p>
              </div>
            </a>
          </div>
        </header>

        {/* Right Column: Laptop Mockup */}
        <div className="lg:col-span-7 flex justify-end items-end self-end sm:-mr-[5.5%] lg:-mr-[10.5%]">
          <img
            src={heroLaptop}
            alt="PaySplit salary partition dashboard preview on a laptop"
            className="w-full sm:w-[92%] lg:w-full max-w-[850px] lg:max-w-[1200px] object-contain object-right-bottom select-none pointer-events-none"
          />
        </div>
      </div>

      {activeAuthStep && (
        <AuthModal
          key={activeAuthStep}
          initialMode={activeAuthStep}
          nextPath={nextPath}
          error={sessionExpiredNotice}
          onClose={handleCloseModal}
        />
      )}
    </section>
  );
}
