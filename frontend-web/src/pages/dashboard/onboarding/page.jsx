import { useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import {
  IdentityApprovedModal,
  VerifyIdentityOtpModal,
} from "../../../components/dashboard/onboarding/OnboardingModals";
import OnboardingStepper from "../../../components/dashboard/onboarding/OnboardingStepper";
import {
  BiometricLivenessStep,
  IdentityVerificationStep,
  ProfileBasicsStep,
} from "../../../components/dashboard/onboarding/OnboardingSteps";
import { onboardingService } from "../../../services/onboardingService";
import { ONBOARDING_STEPS } from "../dashboardData";

function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 2) return "your registered phone";
  return `*********${digits.slice(-2)}`;
}

export default function Onboarding() {
  const navigate = useNavigate();
  const { dashboardState, refreshDashboard } = useOutletContext();
  const { user } = dashboardState;

  const [draft, setDraft] = useState({
    country: user.country || "Nigeria",
    dialCode: user.dialCode || "+234",
    phone: user.phone || "",
    region: user.kycRegion || "nigeria",
    method: user.kycMethod || "bvn",
    idNumber: "",
  });

  const [stepIndex, setStepIndex] = useState(0);
  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [devOtp, setDevOtp] = useState("");
  const [approvedModalOpen, setApprovedModalOpen] = useState(false);
  const [activeMethodLabel, setActiveMethodLabel] = useState("BVN");

  const updateDraft = (updates) => {
    setDraft((prev) => ({ ...prev, ...updates }));
  };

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

  const handleProfileBasicsSubmit = async () => {
    await onboardingService.saveProfileBasics({
      country: draft.country,
      dialCode: draft.dialCode,
      phone: draft.phone,
    });
    setStepIndex(1);
  };

  const handleInitiateIdentity = async (method) => {
    setActiveMethodLabel(method.shortLabel);
    const res = await onboardingService.initiateIdentity({
      region: draft.region,
      method: draft.method,
      idNumber: draft.idNumber,
    });
    setDevOtp(res?.devOtp || "");
    setVerifyOtpOpen(true);
  };

  const handleVerifyIdentityCode = async (code) => {
    await onboardingService.verifyIdentityOtp({ code });
    setVerifyOtpOpen(false);
    setDevOtp("");
    setStepIndex(2);
  };

  const handleLivenessCapture = async (imageData) => {
    await onboardingService.completeLiveness({ imageData });
    setApprovedModalOpen(true);
  };

  const handleFinishKyc = async () => {
    setApprovedModalOpen(false);
    await refreshDashboard();
    navigate("/dashboard");
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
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

      <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <OnboardingStepper
            activeStepIndex={stepIndex}
            onSelectStep={setStepIndex}
          />
        </div>

        <section className="lg:col-span-8 flex flex-col rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-7">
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

          <div className="flex flex-1 items-center">
            {stepIndex === 0 && (
              <ProfileBasicsStep
                values={draft}
                onChange={updateDraft}
                onContinue={handleProfileBasicsSubmit}
              />
            )}

            {stepIndex === 1 && (
              <IdentityVerificationStep
                values={draft}
                onChange={updateDraft}
                onVerify={handleInitiateIdentity}
              />
            )}

            {stepIndex === 2 && (
              <BiometricLivenessStep onCapture={handleLivenessCapture} />
            )}
          </div>
        </section>
      </div>

      <VerifyIdentityOtpModal
        isOpen={verifyOtpOpen}
        methodLabel={activeMethodLabel}
        verificationTarget={user?.email || maskPhone(draft.phone)}
        devOtp={devOtp}
        onClose={() => setVerifyOtpOpen(false)}
        onVerifyCode={handleVerifyIdentityCode}
        onResendCode={() =>
          onboardingService.initiateIdentity({
            region: draft.region,
            method: draft.method,
            idNumber: draft.idNumber,
          })
        }
      />

      <IdentityApprovedModal
        isOpen={approvedModalOpen}
        methodLabel={activeMethodLabel}
        onClose={() => setApprovedModalOpen(false)}
        onContinue={handleFinishKyc}
      />
    </div>
  );
}
