import { useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import {
  IdentityApprovedModal,
  VerifyIdentityOtpModal,
} from "../../../components/dashboard/onboarding/OnboardingModals";
import { ONBOARDING_STEPS } from "../dashboardData";
import OnboardingStepper from "../../../components/dashboard/onboarding/OnboardingStepper";
import {
  BiometricLivenessStep,
  IdentityVerificationStep,
  ProfileBasicsStep,
} from "../../../components/dashboard/onboarding/OnboardingSteps";

function maskPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 2) return "*********78";
  return `*********${digits.slice(-2)}`;
}

export default function Onboarding() {
  const navigate = useNavigate();
  const { dashboardState, updateKycDraft, completeOnboarding } =
    useOutletContext();

  const [stepIndex, setStepIndex] = useState(0);
  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [approvedModalOpen, setApprovedModalOpen] = useState(false);
  const [activeMethodLabel, setActiveMethodLabel] = useState("BVN");

  const values = dashboardState.kycData;

  const handlePrevious = () => {
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  };

  const handleSkip = () => {
    if (stepIndex < ONBOARDING_STEPS.length - 1) {
      setStepIndex((prev) => prev + 1);
    } else {
      navigate("/dashboard");
    }
  };

  const handleFinishKyc = () => {
    setApprovedModalOpen(false);
    completeOnboarding(values);
    navigate("/dashboard");
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
      {/* Page Header & Breadcrumb */}
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
          Complete KYC
        </h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">Onboarding</span>
        </nav>
      </div>

      {/* Main Two-Panel Card */}
      <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <OnboardingStepper
            activeStepIndex={stepIndex}
            onSelectStep={setStepIndex}
          />
        </div>

        <section className="lg:col-span-8 flex flex-col rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-7">
          {/* Top Navigation Bar inside Step Card */}
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={stepIndex === 0}
              className={`inline-flex items-center gap-1.5 font-medium transition ${
                stepIndex === 0
                  ? "text-[#98A2B3] cursor-not-allowed"
                  : "text-[#344054] hover:text-[#101828] cursor-pointer"
              }`}
            >
              <span aria-hidden="true">&lsaquo;</span>
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={handleSkip}
              className="inline-flex items-center gap-1.5 font-medium text-[#33A7F5] hover:underline cursor-pointer"
            >
              <span>Skip step</span>
              <span aria-hidden="true">&rsaquo;</span>
            </button>
          </div>

          {/* Step Content */}
          <div className="flex flex-1 items-center">
            {stepIndex === 0 && (
              <ProfileBasicsStep
                values={values}
                onChange={updateKycDraft}
                onContinue={() => setStepIndex(1)}
              />
            )}

            {stepIndex === 1 && (
              <IdentityVerificationStep
                values={values}
                onChange={updateKycDraft}
                onVerify={(method) => {
                  setActiveMethodLabel(method.shortLabel);
                  setVerifyOtpOpen(true);
                }}
              />
            )}

            {stepIndex === 2 && (
              <BiometricLivenessStep
                onCapture={() => setApprovedModalOpen(true)}
              />
            )}
          </div>
        </section>
      </div>

      {/* Step 2 OTP Overlay */}
      <VerifyIdentityOtpModal
        isOpen={verifyOtpOpen}
        methodLabel={activeMethodLabel}
        maskedPhone={maskPhone(values.phone)}
        onClose={() => setVerifyOtpOpen(false)}
        onVerified={() => {
          setVerifyOtpOpen(false);
          setStepIndex(2);
        }}
      />

      {/* Step 3 Identity Approved Overlay */}
      <IdentityApprovedModal
        isOpen={approvedModalOpen}
        methodLabel={activeMethodLabel}
        onClose={() => setApprovedModalOpen(false)}
        onContinue={handleFinishKyc}
      />
    </div>
  );
}
