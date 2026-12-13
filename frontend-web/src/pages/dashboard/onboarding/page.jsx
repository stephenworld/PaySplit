import { useEffect, useState } from "react";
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
import { KYC_STATUS_META, ONBOARDING_STEPS } from "../dashboardData";

function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 2) return "";
  return `*********${digits.slice(-2)}`;
}

export default function Onboarding() {
  const navigate = useNavigate();
  const { dashboardState, realtimeVersion = 0, refreshDashboard } = useOutletContext();
  const { user, partitionsConfigured, sharedPaystackAccount = {} } = dashboardState;

  const [draft, setDraft] = useState({
    country: user.country || "Nigeria",
    dialCode: user.dialCode || "+234",
    phone: user.phone || "",
    region: user.kycRegion || (user.country && user.country !== "Nigeria" ? "international" : "nigeria"),
    method: user.kycMethod || (user.kycRegion === "international" ? "passport" : "bvn"),
    legalName:
      user.kycLegalName || `${user.firstName || ""} ${user.lastName || ""}`.trim(),
    dateOfBirth: user.kycDob || "",
    residentialAddress: user.kycAddress || "",
    idNumber: "",
    documentFile: null,
  });

  const [stepIndex, setStepIndex] = useState(() => {
    if (typeof user.kycStep === "number") {
      return Math.max(0, Math.min(2, user.kycStep));
    }
    return user.phone ? 1 : 0;
  });
  const [uploadedDoc, setUploadedDoc] = useState(null);
  const [resubmitBusy, setResubmitBusy] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [approvedModalOpen, setApprovedModalOpen] = useState(false);
  const [pendingReviewResult, setPendingReviewResult] = useState(
    user.kycStatus === "pending_review",
  );
  const [provisionedDva, setProvisionedDva] = useState(null);
  const [activeMethodLabel, setActiveMethodLabel] = useState("BVN");

  useEffect(() => {
    let active = true;
    onboardingService
      .getDocument()
      .then((res) => {
        if (active && res?.document) {
          setUploadedDoc(res.document);
        }
      })
      .catch(() => {
        // Ignore document lookup errors on initial onboarding render.
      });
    return () => {
      active = false;
    };
  }, [user.kycStatus, realtimeVersion]);

  const statusMeta =
    KYC_STATUS_META[user.kycStatus] || KYC_STATUS_META.not_started;
  const isApproved = user.kycStatus === "approved";
  const isPendingReview = user.kycStatus === "pending_review";
  const isNeedsAttention =
    user.kycStatus === "rejected" ||
    user.kycStatus === "action_required" ||
    user.kycStatus === "reverification_required";

  const updateDraft = (updates) => {
    setDraft((prev) => ({ ...prev, ...updates }));
  };

  const syncStep = async (nextStep) => {
    setStepIndex(nextStep);
    try {
      await onboardingService.saveProgress({ step: nextStep });
    } catch {
      // Local step transition remains smooth even if background sync fails.
    }
  };

  const handlePrevious = () => {
    if (stepIndex > 0) {
      syncStep(stepIndex - 1);
    }
  };

  const handleSkip = () => {
    if (stepIndex < ONBOARDING_STEPS.length - 1) {
      syncStep(stepIndex + 1);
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
    await refreshDashboard();
  };

  const handleInitiateIdentity = async (method) => {
    setActiveMethodLabel(method.shortLabel);
    if (draft.region === "international") {
      const res = await onboardingService.uploadDocument({
        method: draft.method,
        legalName: draft.legalName,
        dateOfBirth: draft.dateOfBirth,
        residentialAddress: draft.residentialAddress,
        file: draft.documentFile,
      });
      if (res?.document) {
        setUploadedDoc(res.document);
      }
      setDraft((prev) => ({ ...prev, documentFile: null }));
      setPendingReviewResult(true);
      setApprovedModalOpen(true);
      await refreshDashboard();
      return;
    }

    await onboardingService.initiateIdentity({
      region: draft.region,
      method: draft.method,
      idNumber: draft.idNumber,
    });
    setVerifyOtpOpen(true);
  };

  const handleVerifyIdentityCode = async (code) => {
    await onboardingService.verifyIdentityOtp({ code });
    setVerifyOtpOpen(false);
    setStepIndex(2);
    await refreshDashboard();
  };

  const handleLivenessCapture = async (imageData) => {
    const res = await onboardingService.completeLiveness({ imageData });
    setPendingReviewResult(res?.user?.kycStatus === "pending_review");
    setProvisionedDva(res?.dva || null);
    setApprovedModalOpen(true);
    await refreshDashboard();
  };

  const handleFinishKyc = async () => {
    setApprovedModalOpen(false);
    await refreshDashboard({ silent: true });
    if (user.kycStatus !== "pending_review" && !pendingReviewResult && !partitionsConfigured) {
      navigate("/dashboard?setup=partitions");
    } else {
      navigate("/dashboard");
    }
  };

  const handleResubmit = async () => {
    setResubmitBusy(true);
    setStatusError("");
    try {
      await onboardingService.resubmit();
      await refreshDashboard();
      setStepIndex(1);
    } catch (err) {
      setStatusError(err?.message || "Unable to restart verification.");
    } finally {
      setResubmitBusy(false);
    }
  };

  const stepperActiveIndex = isApproved || isPendingReview ? 3 : isNeedsAttention ? 1 : stepIndex;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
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

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${statusMeta.tone}`}
          >
            KYC: {statusMeta.label}
          </span>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
        >
          {statusError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <OnboardingStepper
            activeStepIndex={stepperActiveIndex}
            onSelectStep={(idx) => {
              if (!isApproved && !isPendingReview) {
                syncStep(idx);
              }
            }}
          />
        </div>

        <section className="lg:col-span-8 flex flex-col rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-7">
          {!isApproved && !isPendingReview && !isNeedsAttention && (
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <button
                type="button"
                onClick={handlePrevious}
                disabled={stepIndex === 0}
                className={`inline-flex items-center gap-1.5 font-medium transition ${stepIndex === 0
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
          )}

          <div className="flex flex-1 items-center">
            {isApproved ? (
              <div className="mx-auto w-full max-w-[480px] py-6 text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#ECFDF3] text-[#027A48]">
                  <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <span className="inline-flex rounded-full border border-[#D1FADF] bg-[#ECFDF3] px-3 py-0.5 text-xs font-medium text-[#027A48]">
                    Verified
                  </span>
                  <h2 className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                    Identity Verification Complete
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
                    Your identity is verified and your account is ready to fund via
                    Paystack and run automated salary splits.
                  </p>
                </div>

                <dl className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-left text-xs sm:text-sm space-y-2.5">
                  <div className="flex items-center justify-between">
                    <dt className="text-[#667085]">Receiving Channel</dt>
                    <dd className="font-semibold text-[#101828]">
                      {sharedPaystackAccount?.hasDisplayAccount
                        ? sharedPaystackAccount.accountNumber
                        : "Shared Paystack Checkout"}
                    </dd>
                  </div>
                  {sharedPaystackAccount?.bankName && (
                    <div className="flex items-center justify-between">
                      <dt className="text-[#667085]">Bank</dt>
                      <dd className="font-medium text-[#101828]">
                        {sharedPaystackAccount.bankName}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <dt className="text-[#667085]">Method</dt>
                    <dd className="font-medium uppercase text-[#101828]">
                      {user.kycMethod || "BVN"}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col sm:flex-row gap-3">
                  <Link
                    to="/dashboard"
                    className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50"
                  >
                    Go to Dashboard
                  </Link>
                  {!partitionsConfigured && (
                    <Link
                      to="/dashboard?setup=partitions"
                      className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3]"
                    >
                      Setup Partitions Checklist
                    </Link>
                  )}
                </div>
              </div>
            ) : isPendingReview ? (
              <div className="mx-auto w-full max-w-[480px] py-6 text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FFFAEB] text-[#B54708]">
                  <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
                  </svg>
                </div>
                <div>
                  <span className="inline-flex rounded-full border border-[#FEDF89] bg-[#FFFAEB] px-3 py-0.5 text-xs font-medium text-[#B54708]">
                    Pending Review
                  </span>
                  <h2 className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                    Verification Under Review
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
                    Our compliance team is reviewing your submitted identity
                    document. Live deposits, wallet moves, and split execution
                    remain locked until approved.
                  </p>
                </div>

                {uploadedDoc && (
                  <dl className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-left text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#667085]">Submitted Document</dt>
                      <dd className="font-medium text-[#101828] truncate">
                        {uploadedDoc.fileName}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#667085]">Document Type</dt>
                      <dd className="font-medium capitalize text-[#101828]">
                        {uploadedDoc.method === "license" ? "Driver's License" : "Passport"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#667085]">Submitted On</dt>
                      <dd className="font-medium text-[#101828]">
                        {uploadedDoc.uploadedAt}
                      </dd>
                    </div>
                  </dl>
                )}

                <Link
                  to="/dashboard"
                  className="inline-flex w-full items-center justify-center rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3]"
                >
                  Back to Dashboard
                </Link>
              </div>
            ) : isNeedsAttention ? (
              <div className="mx-auto w-full max-w-[480px] py-6 text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FEF3F2] text-[#B42318]">
                  <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" d="M12 8v5M12 16h.01" />
                  </svg>
                </div>
                <div>
                  <span
                    className={`inline-flex rounded-full border px-3 py-0.5 text-xs font-medium ${statusMeta.tone}`}
                  >
                    {statusMeta.label}
                  </span>
                  <h2 className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                    {user.kycStatus === "reverification_required"
                      ? "Re-verification Required"
                      : user.kycStatus === "action_required"
                        ? "Additional KYC Action Required"
                        : "Verification Could Not Be Approved"}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
                    Review the compliance feedback below and update your identity verification.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-left text-xs sm:text-sm text-[#B42318]">
                  <p className="font-semibold">
                    {user.kycStatus === "rejected" ? "Rejection Reason" : "Required Action"}
                  </p>
                  <p className="mt-1 leading-relaxed">
                    {user.kycRejectionReason ||
                      "Submitted identity details require updated verification."}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={resubmitBusy}
                  onClick={handleResubmit}
                  className="w-full rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
                >
                  {resubmitBusy ? "Preparing resubmission..." : "Update & Resubmit Verification"}
                </button>
              </div>
            ) : (
              <>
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
              </>
            )}
          </div>
        </section>
      </div>

      <VerifyIdentityOtpModal
        isOpen={verifyOtpOpen}
        methodLabel={activeMethodLabel}
        verificationTarget={maskPhone(draft.phone) || user?.email}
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
        isPendingReview={pendingReviewResult}
        dvaInfo={provisionedDva}
        onClose={() => setApprovedModalOpen(false)}
        onContinue={handleFinishKyc}
      />
    </div>
  );
}
