import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/**
 * Accessible modal dialog container with Escape key handling,
 * backdrop click dismissal, body scroll lock, and focus management.
 *
 * @param {object} props
 * @param {boolean} [props.isOpen=true]
 * @param {() => void} [props.onClose]
 * @param {boolean} [props.closeOnBackdropClick=true]
 * @param {boolean} [props.closeOnEscape=true]
 * @param {boolean} [props.showCloseButton=true]
 * @param {string} [props.ariaLabel]
 * @param {string} [props.ariaLabelledBy]
 * @param {string} [props.className]
 * @param {string} [props.containerClassName]
 * @param {import("react").ReactNode} props.children
 */
export default function Modal({
  isOpen = true,
  onClose,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  showCloseButton = true,
  ariaLabel,
  ariaLabelledBy,
  className = "max-w-[440px] p-6 sm:p-8",
  containerClassName = "items-center justify-center",
  children,
}) {
  const panelRef = useRef(null);
  const mouseDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previousActiveElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    if (panel) {
      const hasFocusInside = panel.contains(document.activeElement);
      if (!hasFocusInside) {
        const firstFocusable = panel.querySelector(FOCUSABLE_SELECTOR);
        if (firstFocusable instanceof HTMLElement) {
          firstFocusable.focus();
        } else {
          panel.focus();
        }
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;

      const focusables = Array.from(
        panelRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      ).filter(
        (el) =>
          el instanceof HTMLElement &&
          el.offsetParent !== null &&
          !el.hasAttribute("inert"),
      );

      if (focusables.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey) {
        if (
          document.activeElement === first ||
          !panelRef.current.contains(document.activeElement)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !panelRef.current.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousActiveElement && previousActiveElement.isConnected) {
        previousActiveElement.focus();
      }
    };
  }, [isOpen, closeOnEscape]);

  if (!isOpen) return null;

  const handleBackdropMouseDown = (event) => {
    mouseDownOnBackdropRef.current = event.target === event.currentTarget;
  };

  const handleBackdropClick = (event) => {
    if (
      closeOnBackdropClick &&
      mouseDownOnBackdropRef.current &&
      event.target === event.currentTarget
    ) {
      onClose?.();
    }
    mouseDownOnBackdropRef.current = false;
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-black/65 backdrop-blur-[2px] p-3 sm:p-4 font-[Inter] ${containerClassName}`}
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        tabIndex={-1}
        className={`relative w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden rounded-2xl bg-white text-[#101828] shadow-2xl outline-none transition-[max-width] duration-200 ${className}`}
      >
        {showCloseButton && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute right-2.5 top-2.5 inline-flex h-11 w-11 items-center justify-center rounded-xl text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        )}

        {children}
      </div>
    </div>
  );
}
