import { useNavigate } from "react-router";
import logo_black from "../../../assets/logo-black.png";
import BaseAuthModal from "../../../components/auth/AuthModal";
import { useAuth } from "../../../context/AuthContext";

const WELCOME_STEPS = [
    {
        step: "Step 1",
        title: "Profile & Identity Verification",
        description: "Biometric liveness",
    },
    {
        step: "Step 2",
        title: "Setup Checklist",
        description: "Income, vaults & rules",
    },
];

function StepBadge({ label }) {
    return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-2.5 py-1 text-xs font-medium text-[#667085]">
            <svg
                className="h-3.5 w-3.5 text-[#98A2B3]"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
            >
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            <span>{label}</span>
        </span>
    );
}

function PaySplitWelcome({ titleId, formData, onClose }) {
    const navigate = useNavigate();
    const displayName = formData.firstName.trim() || "there";

    const handleNavigate = (path) => {
        onClose?.();
        navigate(path);
    };

    return (
        <div className="relative text-center">
            {/* Radial Sunburst Rays + Dark-to-Blue Checkmark Badge */}
            <div className="relative mx-auto mb-6 flex h-24 w-24 items-center justify-center">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 left-1/2 h-[320px] w-[420px] -translate-x-1/2 bg-[repeating-conic-gradient(from_-8deg,rgba(148,163,184,0.13)_0deg_11deg,transparent_11deg_22deg)] [mask-image:radial-gradient(circle_at_50%_46%,black_15%,transparent_70%)]"
                />
                <div className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full bg-[linear-gradient(180deg,#050B12_0%,#0B3F6C_55%,#33A7F5_100%)] text-white shadow-[0_10px_24px_rgba(11,63,108,0.28)]">
                    <svg
                        className="h-9 w-9"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={3.25}
                        aria-hidden="true"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 12.5l4.5 4.5L19 7.5"
                        />
                    </svg>
                </div>
            </div>

            <h2
                id={titleId}
                className="relative text-xl sm:text-[24px] font-semibold tracking-[-0.01em] text-[#101828]"
            >
                Welcome to PaySplit, {displayName}
            </h2>
            <p className="relative mx-auto mt-2 max-w-[460px] text-xs sm:text-sm leading-relaxed text-[#667085]">
                Your account and security credentials are confirmed. Let&apos;s
                personalise your profile and set up your salary partitions in under 3
                minutes.
            </p>

            {/* Next Step Cards */}
            <div className="relative mt-7 grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                {WELCOME_STEPS.map((item) => (
                    <div
                        key={item.step}
                        className="rounded-2xl border border-[#EAECF0] bg-white p-5 transition hover:border-[#33A7F5]/50"
                    >
                        <StepBadge label={item.step} />
                        <h3 className="mt-3.5 text-sm sm:text-[15px] font-semibold text-[#101828]">
                            {item.title}
                        </h3>
                        <p className="mt-1 text-xs sm:text-[13px] text-[#667085]">
                            {item.description}
                        </p>
                    </div>
                ))}
            </div>

            {/* Bottom Action Bar with Full-Width Divider */}
            <div className="-mx-6 sm:-mx-8 mt-7 border-t border-[#EAECF0] px-6 sm:px-8 pt-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                        type="button"
                        onClick={() => handleNavigate("/dashboard")}
                        className="w-full rounded-xl border border-[#D0D5DD] bg-white py-3 text-sm font-medium text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                    >
                        Go to Dashboard
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavigate("/dashboard/onboarding")}
                        className="w-full rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 cursor-pointer"
                    >
                        Continue to KYC
                    </button>
                </div>
            </div>
        </div>
    );
}

/**
 * PaySplit-branded AuthModal wrapper for the landing page.
 * Injects PaySplit branding and onboarding navigation while delegating
 * core auth UI and modal mechanics to the reusable AuthModal component.
 *
 * @param {import("../../../components/auth/AuthModal").AuthModalProps} props
 */
export default function AuthModal({ nextPath = "/dashboard", onClose, ...props }) {
    const navigate = useNavigate();
    const {
        login,
        signup,
        verifyOtp,
        resendOtp,
        forgotPassword,
        resetPassword,
    } = useAuth();

    return (
        <BaseAuthModal
            brandName="PaySplit"
            logo={<img src={logo_black} alt="PaySplit logo" className="h-10 w-10 object-contain" />}
            welcomeClassName="max-w-155 px-6 pt-8 pb-6 sm:px-8 sm:pt-10 sm:pb-6"
            onLogin={login}
            onSignup={signup}
            onVerifyOtp={({ code, email }) => verifyOtp({ code, email, purpose: "signup" })}
            onResendOtp={({ email }) => resendOtp({ email, purpose: "signup" })}
            onForgotPassword={forgotPassword}
            onResetPassword={resetPassword}
            onSuccess={({ mode }) => {
                if (mode === "login") {
                    onClose?.();
                    navigate(nextPath || "/dashboard");
                }
            }}
            onClose={onClose}
            renderWelcome={(ctx) => <PaySplitWelcome {...ctx} />}
            {...props}
        />
    );
}
