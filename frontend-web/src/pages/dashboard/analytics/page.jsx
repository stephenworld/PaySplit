import { useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import {
  CashFlowCard,
  SalaryPartitionCard,
} from "../../../components/dashboard/DashboardCharts";
import {
  DATE_RANGE_OPTIONS,
  computeSplitSummary,
  formatNaira,
} from "../dashboardData";

export default function Analytics() {
  const { dashboardState } = useOutletContext();
  const [dateRange, setDateRange] = useState(DATE_RANGE_OPTIONS[0]);

  const {
    salaryIncome,
    salaryBalance,
    walletsMonthlyAllocation,
    beneficiariesMonthlyAllocation,
    remainingSalary,
    wallets,
    beneficiaries,
    splitRules,
    cashFlowSeries,
  } = dashboardState;

  const splitSummary = useMemo(
    () => computeSplitSummary(splitRules, salaryIncome.monthlySalary),
    [splitRules, salaryIncome.monthlySalary],
  );

  const totalWalletBalance = useMemo(
    () => wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0),
    [wallets],
  );

  const totalBeneficiaryDisbursed = useMemo(
    () =>
      beneficiaries.reduce(
        (sum, b) => sum + (Number(b.totalAllocated) || 0),
        0,
      ),
    [beneficiaries],
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
      <div>
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
          Analytics
        </h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">Analytics</span>
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs text-[#667085]">Monthly Salary Baseline</p>
          <p className="mt-2 text-2xl font-semibold text-[#101828]">
            {formatNaira(salaryIncome.monthlySalary, { decimals: 0 })}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs text-[#667085]">Current Salary Balance</p>
          <p className="mt-2 text-2xl font-semibold text-[#101828]">
            {formatNaira(salaryBalance, { decimals: 0 })}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs text-[#667085]">Total Saved in Wallets</p>
          <p className="mt-2 text-2xl font-semibold text-[#33A7F5]">
            {formatNaira(totalWalletBalance, { decimals: 0 })}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs text-[#667085]">Disbursed to Beneficiaries</p>
          <p className="mt-2 text-2xl font-semibold text-[#101828]">
            {formatNaira(totalBeneficiaryDisbursed, { decimals: 0 })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <CashFlowCard
            totalAmount={salaryIncome.monthlySalary || totalWalletBalance}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            series={cashFlowSeries}
          />
        </div>
        <div className="lg:col-span-4">
          <SalaryPartitionCard
            remaining={
              salaryIncome.monthlySalary > 0 ? remainingSalary : salaryBalance
            }
            walletsTotal={walletsMonthlyAllocation}
            beneficiariesTotal={beneficiariesMonthlyAllocation}
            remainingPercentLabel={
              salaryIncome.monthlySalary > 0
                ? `${Math.max(0, 100 - splitSummary.allocationPercent)}% Left`
                : "-% Left"
            }
          />
        </div>
      </div>
    </div>
  );
}
