import { useRef, useState } from "react";

const INPUT_BASE_CLASSES =
  "w-full rounded-xl border px-3.5 py-2.5 sm:py-3 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500";

const INPUT_STATE_CLASSES = {
  default:
    "border-gray-200 focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20",
  error:
    "border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20",
};

/**
 * Feedback banner for form-level errors or status confirmations.
 */
export function AuthAlert({ variant = "error", message }) {
  if (!message) return null;

  const isError = variant === "error";
  const styles = isError
    ? "border-red-200 bg-red-50 text-red-700"
    : "border-[#33A7F5]/30 bg-[#33A7F5]/10 text-[#0B5A91]";

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm ${styles}`}
    >
      {message}
    </div>
  );
}

/**
 * Labeled text/email input with consistent styling and accessible inline errors.
 */
export function AuthField({
  id,
  label,
  name,
  type = "text",
  value,
  onChange,
  placeholder,
  error,
  autoComplete,
  disabled = false,
  inputRef,
  className = "",
}) {
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs sm:text-sm font-medium text-[#344054]"
      >
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId}
        className={`${INPUT_BASE_CLASSES} ${error ? INPUT_STATE_CLASSES.error : INPUT_STATE_CLASSES.default
          }`}
      />
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Password input with an accessible visibility toggle.
 */
export function PasswordField({
  id,
  label = "Password",
  name = "password",
  value,
  onChange,
  placeholder = "••••••••",
  error,
  autoComplete = "current-password",
  disabled = false,
  inputRef,
}) {
  const [visible, setVisible] = useState(false);
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs sm:text-sm font-medium text-[#344054]"
      >
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={visible ? "text" : "password"}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId}
          className={`${INPUT_BASE_CLASSES} pr-10 ${error ? INPUT_STATE_CLASSES.error : INPUT_STATE_CLASSES.default
            }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] disabled:cursor-not-allowed cursor-pointer"
        >
          {visible ? (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 3l18 18M10.584 10.587a2 2 0 002.828 2.826M9.363 5.365A9.466 9.466 0 0112 5c4.478 0 8.268 2.943 9.542 7a9.73 9.73 0 01-1.91 3.377M6.228 6.228A9.696 9.696 0 002.458 12c1.274 4.057 5.064 7 9.542 7 1.652 0 3.218-.422 4.585-1.163"
              />
            </svg>
          ) : (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
              />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Multi-digit OTP verification input supporting paste and keyboard navigation.
 */
export function OtpInput({
  length = 6,
  digits,
  onChange,
  disabled = false,
  error,
  firstInputRef,
}) {
  const inputRefs = useRef([]);

  const setInputRef = (index, node) => {
    inputRefs.current[index] = node;
    if (index === 0 && firstInputRef) {
      firstInputRef.current = node;
    }
  };

  const focusIndex = (index) => {
    inputRefs.current[index]?.focus();
  };

  const handleDigitChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      onChange(next);
      return;
    }

    // Handle multi-character input (e.g. autofill or fast paste into one box)
    if (cleaned.length > 1) {
      const next = [...digits];
      cleaned
        .slice(0, length - index)
        .split("")
        .forEach((char, offset) => {
          next[index + offset] = char;
        });
      onChange(next);
      focusIndex(Math.min(index + cleaned.length, length - 1));
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    onChange(next);
    if (index < length - 1) {
      focusIndex(index + 1);
    }
  };

  const handleKeyDown = (index, event) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      focusIndex(index - 1);
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      focusIndex(index + 1);
    }
  };

  const handlePaste = (event) => {
    event.preventDefault();
    const pasted = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, length)
      .split("");

    if (!pasted.length) return;

    const next = Array.from({ length }, (_, idx) => pasted[idx] ?? "");
    onChange(next);
    focusIndex(Math.min(pasted.length, length - 1));
  };

  return (
    <div>
      <div onPaste={handlePaste} className="grid grid-cols-6 gap-2 sm:gap-2.5">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => setInputRef(idx, el)}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? "one-time-code" : "off"}
            maxLength={length}
            value={digit}
            disabled={disabled}
            onChange={(e) => handleDigitChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            aria-label={`Verification digit ${idx + 1}`}
            aria-invalid={Boolean(error)}
            className={`h-11 sm:h-[52px] w-full rounded-xl border text-center text-lg font-medium text-[#101828] outline-none transition disabled:cursor-not-allowed disabled:bg-gray-50 ${error
              ? "border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
              : "border-gray-200 focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              }`}
          />
        ))}
      </div>
      {error && (
        <p className="mt-2 text-center text-xs text-red-600">{error}</p>
      )}
    </div>
  );
}

/**
 * Primary form submission button with loading indicator.
 */
export function AuthSubmitButton({
  type = "submit",
  onClick,
  isLoading = false,
  loadingText = "Please wait...",
  disabled = false,
  className = "",
  children,
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isLoading || disabled}
      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer ${className}`}
    >
      {isLoading && (
        <svg
          className="h-4 w-4 animate-spin"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
          />
        </svg>
      )}
      <span>{isLoading ? loadingText : children}</span>
    </button>
  );
}
