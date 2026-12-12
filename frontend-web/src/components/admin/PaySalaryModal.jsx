import { useRef, useState } from "react";
import Modal from "../Modal";
import { AuthAlert, AuthSubmitButton } from "../auth/AuthFormFields";
import { formatNaira } from "../../pages/dashboard/dashboardData";
import { adminService } from "../../services/adminService";

function createIdempotencyKey(employeeId) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `admin-pay-${employeeId}-${crypto.randomUUID()}`;
  }
  return `admin-pay-${employeeId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Salary payment initiation form modal for PRD FR-32 Admin-Initiated Salary Pay-Ins.
 * Leaves post-payment confirmation UI to SalaryPaidConfirmationModal (triggered only on API success).
 */
export default function PaySalaryModal({
  isOpen,
  employee,
  activeRules = [],
  onClose,
  onExecuted,
}) {
  const [amount, setAmount] = useState(
    employee?.salaryAmount > 0 ? String(employee.salaryAmount) : "250000",
  );
  const [source, setSource] = useState(employee?.employer || "PaySplit Test Payroll");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submissionKeyRef = useRef("");

  if (!employee) return null;

  const numericAmount = Number(amount) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (numericAmount <= 0) {
      setError("Enter a salary pay-in amount greater than zero.");
      return;
    }

    if (!submissionKeyRef.current) {
      submissionKeyRef.current = createIdempotencyKey(employee.id);
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await adminService.paySalary(employee.id, {
        amount: numericAmount,
        source: source.trim(),
        idempotencyKey: submissionKeyRef.current,
      });
      submissionKeyRef.current = "";
      onExecuted?.(res?.execution ?? null, employee);
    } catch (err) {
      submissionKeyRef.current = "";
      setError(err?.message || "Failed to execute salary pay-in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? undefined : onClose}
      closeOnBackdropClick={!submitting}
      closeOnEscape={!submitting}
      showCloseButton={!submitting}
      ariaLabel={`Pay Salary to ${employee.fullName}`}
      className="max-w-[520px] p-6 sm:p-7"
    >
      <div className="text-center">
        <h2 className="text-xl font-semibold text-[#101828]">
          Initiate Salary Pay-In
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          {employee.fullName} &middot; {employee.bankName} ({employee.maskedAccountNumber})
        </p>
      </div>

      <AuthAlert variant="error" message={error} />

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="admin-payin-amount" className="mb-1.5 block text-xs font-medium text-[#344054]">
              Salary Amount (NGN)
            </label>
            <input
              id="admin-payin-amount"
              type="number"
              min="1"
              step="0.01"
              disabled={submitting}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5] disabled:bg-gray-50"
            />
          </div>
          <div>
            <label htmlFor="admin-payin-source" className="mb-1.5 block text-xs font-medium text-[#344054]">
              Employer / Source Label
            </label>
            <input
              id="admin-payin-source"
              type="text"
              disabled={submitting}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5] disabled:bg-gray-50"
            />
          </div>
        </div>

        {activeRules.length > 0 && (
          <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5">
            <p className="text-xs font-semibold text-[#344054]">
              Active Split Rules Preview ({activeRules.length})
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-[#667085]">
              {activeRules.map((rule) => {
                const expected =
                  rule.method === "percentage"
                    ? (numericAmount * Number(rule.value)) / 100
                    : Number(rule.value);
                return (
                  <li key={rule.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      P{rule.priority} &middot; {rule.name} ({rule.destination})
                    </span>
                    <span className="shrink-0 font-medium text-[#101828]">
                      {formatNaira(expected, { decimals: 0 })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-11 rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] hover:bg-gray-50 disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <AuthSubmitButton
            isLoading={submitting}
            loadingText="Paying Salary..."
            disabled={submitting}
          >
            Pay Salary
          </AuthSubmitButton>
        </div>
      </form>
    </Modal>
  );
}
