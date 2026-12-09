import { ONBOARDING_STEPS } from "../../../pages/dashboard/dashboardData";

/**
 * Left-hand vertical stepper panel for the Complete KYC workflow.
 */
export default function OnboardingStepper({
  activeStepIndex,
  onSelectStep,
  helperText = "We'll use this number for verification and messages about your account.",
}) {
  return (
    <aside className="flex flex-col items-center justify-between rounded-2xl border border-[#E3EFFB] bg-[linear-gradient(180deg,#EAF5FF_0%,#F6FAFF_58%,#FFFFFF_100%)] p-6 text-center sm:p-8 lg:min-h-[540px]">
      {/* Stacked ID Card Illustration */}
      <div className="mt-2 flex items-center justify-center" aria-hidden="true">
        <svg className="h-20 w-20 drop-shadow-sm" viewBox="0 0 80 80" fill="none">
          <rect x="20" y="6" width="40" height="52" rx="7" fill="#F2F4F7" />
          <rect x="18" y="10" width="44" height="54" rx="7" fill="#F9FAFB" stroke="#E5E7EB" />
          <rect x="16" y="14" width="48" height="56" rx="8" fill="#FFFFFF" stroke="#E5E7EB" />
          <circle cx="40" cy="31" r="6" fill="#667085" />
          <path
            d="M30 46c0-4.4 4.5-7 10-7s10 2.6 10 7"
            fill="#667085"
          />
          <rect x="26" y="52" width="28" height="3.5" rx="1.75" fill="#98A2B3" />
          <rect x="30" y="58.5" width="20" height="3" rx="1.5" fill="#D0D5DD" />
        </svg>
      </div>

      {/* Vertical Steps */}
      <ol className="my-8 flex flex-col items-center gap-6" aria-label="Onboarding steps">
        {ONBOARDING_STEPS.map((step, index) => {
          const isCompleted = index < activeStepIndex;
          const isActive = index === activeStepIndex;

          return (
            <li key={step.id}>
              <button
                type="button"
                disabled={!isCompleted}
                onClick={() => isCompleted && onSelectStep?.(index)}
                className={`flex flex-col items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded-lg px-2 py-1 ${
                  isCompleted ? "cursor-pointer" : "cursor-default"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] transition ${
                    isActive
                      ? "bg-[#33A7F5] text-white"
                      : isCompleted
                        ? "bg-[#101828] text-white"
                        : "border border-[#D0D5DD] bg-white text-[#98A2B3]"
                  }`}
                >
                  <svg
                    className="h-3 w-3"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.75}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </span>
                <span
                  className={`text-sm sm:text-[15px] transition ${
                    isActive
                      ? "font-medium text-[#33A7F5]"
                      : "text-[#667085]"
                  }`}
                >
                  {step.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <p className="max-w-[235px] text-xs leading-relaxed text-[#344054]">
        {helperText}
      </p>
    </aside>
  );
}
