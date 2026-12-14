import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import CreateWalletModal from "../../../components/dashboard/CreateWalletModal";
import BeneficiaryModal from "../../../components/dashboard/destinations/BeneficiaryModal";
import {
  BeneficiaryDetailView,
  BeneficiaryTableSection,
} from "../../../components/dashboard/destinations/BeneficiaryViews";
import MoveFundsModal from "../../../components/dashboard/destinations/MoveFundsModal";
import {
  WalletDetailView,
  WalletOverviewSection,
} from "../../../components/dashboard/destinations/WalletViews";
import SplitRuleModal from "../../../components/dashboard/split-rules/SplitRuleModal";
import TransactionDetailsDrawer from "../../../components/dashboard/transactions/TransactionDetailsDrawer";
import { transactionsService } from "../../../services/transactionsService";

export default function Destinations() {
  const {
    dashboardState,
    banks,
    realtimeVersion = 0,
    addWallet,
    moveWalletFunds,
    saveBeneficiary,
    toggleBeneficiaryStatus,
    deleteBeneficiary,
    saveSplitRule,
  } = useOutletContext();

  const {
    user,
    wallets,
    beneficiaries,
    splitRules,
    recentActivities,
    salaryIncome,
    salaryBalance,
  } = dashboardState;
  const isKycApproved = Boolean(
    user?.kycStatus === "approved" || user?.onboardingCompleted,
  );

  const [transactions, setTransactions] = useState(recentActivities);
  const [activeTab, setActiveTab] = useState("wallets");
  const [selectedWalletId, setSelectedWalletId] = useState(null);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState(null);
  const [moveModalWallet, setMoveModalWallet] = useState(null);

  const [beneficiaryModalOpen, setBeneficiaryModalOpen] = useState(false);
  const [editingBeneficiary, setEditingBeneficiary] = useState(null);

  const [ruleModalSeed, setRuleModalSeed] = useState(null);
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    transactionsService
      .list({ limit: 50 })
      .then((res) => {
        if (!cancelled && res?.items) {
          setTransactions(res.items);
        }
      })
      .catch(() => {
        if (!cancelled) setTransactions(recentActivities);
      });
    return () => {
      cancelled = true;
    };
  }, [recentActivities, realtimeVersion]);

  const selectedWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? null,
    [wallets, selectedWalletId],
  );

  const selectedBeneficiary = useMemo(
    () => beneficiaries.find((b) => b.id === selectedBeneficiaryId) ?? null,
    [beneficiaries, selectedBeneficiaryId],
  );

  const findWalletRule = (wallet) =>
    splitRules.find(
      (rule) =>
        rule.destinationType === "wallet" && rule.walletId === wallet.id,
    ) ?? null;

  const findBeneficiaryRule = (beneficiary) =>
    splitRules.find(
      (rule) =>
        rule.destinationType === "beneficiary" &&
        rule.beneficiaryId === beneficiary.id,
    ) ?? null;

  const showStatus = (msg) => {
    setErrorMessage("");
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(""), 3500);
  };

  const handleActionError = (err, fallback) => {
    setErrorMessage(err?.message || fallback);
  };

  const detailLabel = selectedWallet?.name ?? selectedBeneficiary?.name ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
      <div>
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
          Destinations
        </h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          {detailLabel ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectedWalletId(null);
                  setSelectedBeneficiaryId(null);
                }}
                className="text-[#33A7F5] hover:underline cursor-pointer"
              >
                Destinations
              </button>
              <span className="mx-2 text-[#98A2B3]">/</span>
              <span className="text-[#667085]">{detailLabel}</span>
            </>
          ) : (
            <span className="text-[#667085]">Destinations</span>
          )}
        </nav>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
        >
          {statusMessage}
        </div>
      )}

      <div className="rounded-3xl border border-[#EAECF0] bg-white p-5 sm:p-6">
        {selectedWallet ? (
          <WalletDetailView
            wallet={selectedWallet}
            linkedRule={findWalletRule(selectedWallet)}
            transactions={transactions}
            kycApproved={isKycApproved}
            onBack={() => setSelectedWalletId(null)}
            onEditWallet={(wallet) => {
              setEditingWallet(wallet);
              setWalletModalOpen(true);
            }}
            onMoveFunds={(wallet) => setMoveModalWallet(wallet)}
            onReconfigureRule={(wallet, existingRule) => {
              setRuleModalSeed(
                existingRule ?? {
                  name: `${wallet.name} Split`,
                  destinationType: "wallet",
                  walletId: wallet.id,
                  method: "percentage",
                  value: "",
                },
              );
            }}
            onSelectTransaction={setSelectedTxn}
          />
        ) : selectedBeneficiary ? (
          <BeneficiaryDetailView
            beneficiary={selectedBeneficiary}
            linkedRule={findBeneficiaryRule(selectedBeneficiary)}
            transactions={transactions}
            onBack={() => setSelectedBeneficiaryId(null)}
            onToggleStatus={async (id) => {
              try {
                await toggleBeneficiaryStatus(id);
              } catch (err) {
                handleActionError(err, "Unable to update beneficiary status.");
              }
            }}
            onReconfigureRule={(beneficiary, existingRule) => {
              setRuleModalSeed(
                existingRule ?? {
                  name: `${beneficiary.name} Allowance`,
                  destinationType: "beneficiary",
                  beneficiaryId: beneficiary.id,
                  method: "percentage",
                  value: "",
                },
              );
            }}
            onExportTransfer={async (txn) => {
              try {
                await transactionsService.downloadReceipt(txn);
                showStatus(`Downloaded PDF receipt ${txn.reference}.`);
              } catch (err) {
                handleActionError(err, "Unable to download receipt.");
              }
            }}
            onSelectTransaction={setSelectedTxn}
          />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Destination type"
                className="inline-flex rounded-xl bg-[#F2F4F7] p-1 text-xs sm:text-sm"
              >
                {[
                  { id: "wallets", label: "Wallets" },
                  { id: "beneficiary", label: "Beneficiary" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-3.5 py-1.5 transition cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-white font-medium text-[#101828] shadow-xs"
                        : "text-[#667085] hover:text-[#101828]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeTab === "wallets" ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingWallet(null);
                    setWalletModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  <span aria-hidden="true">+</span>
                  <span>Create Wallet</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBeneficiary(null);
                    setBeneficiaryModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  <span aria-hidden="true">+</span>
                  <span>Add beneficiary</span>
                </button>
              )}
            </div>

            {activeTab === "wallets" ? (
              <WalletOverviewSection
                wallets={wallets}
                transactions={transactions}
                onCreateWallet={() => {
                  setEditingWallet(null);
                  setWalletModalOpen(true);
                }}
                onViewWallet={(wallet) => setSelectedWalletId(wallet.id)}
                onSelectTransaction={setSelectedTxn}
              />
            ) : (
              <BeneficiaryTableSection
                beneficiaries={beneficiaries}
                onAddBeneficiary={() => {
                  setEditingBeneficiary(null);
                  setBeneficiaryModalOpen(true);
                }}
                onViewBeneficiary={(item) => setSelectedBeneficiaryId(item.id)}
                onEditBeneficiary={(item) => {
                  setEditingBeneficiary(item);
                  setBeneficiaryModalOpen(true);
                }}
                onToggleStatus={async (id) => {
                  try {
                    await toggleBeneficiaryStatus(id);
                  } catch (err) {
                    handleActionError(err, "Unable to toggle beneficiary.");
                  }
                }}
                onDeleteBeneficiary={async (id) => {
                  try {
                    await deleteBeneficiary(id);
                    showStatus("Beneficiary removed.");
                  } catch (err) {
                    handleActionError(err, "Unable to delete beneficiary.");
                  }
                }}
              />
            )}
          </div>
        )}
      </div>

      {walletModalOpen && (
        <CreateWalletModal
          key={editingWallet?.id ?? "new-wallet"}
          isOpen={walletModalOpen}
          initialWallet={editingWallet}
          existingWallets={wallets}
          onClose={() => {
            setWalletModalOpen(false);
            setEditingWallet(null);
          }}
          onCreate={async (payload) => {
            const result = await addWallet(payload);
            showStatus(
              payload.id
                ? `Updated wallet "${payload.name}".`
                : `Created wallet "${payload.name}".`,
            );
            return result;
          }}
          onCreateAndRule={(wallet) => {
            if (!wallet?.id) return;
            const existing = findWalletRule(wallet);
            setRuleModalSeed(
              existing ?? {
                name: `${wallet.name} Rule`,
                destinationType: "wallet",
                walletId: wallet.id,
                method: "fixed",
                value: "",
              },
            );
          }}
        />
      )}

      {moveModalWallet && (
        <MoveFundsModal
          isOpen={Boolean(moveModalWallet)}
          wallet={moveModalWallet}
          salaryBalance={salaryBalance}
          salaryAccount={{
            accountNumber: user.accountNumber,
            bankName: user.bankName,
            accountName: `${user.firstName} ${user.lastName}`.trim(),
          }}
          onClose={() => setMoveModalWallet(null)}
          onMove={async (movePayload) => {
            await moveWalletFunds(movePayload);
            showStatus("Funds transfer recorded successfully.");
          }}
        />
      )}

      {beneficiaryModalOpen && (
        <BeneficiaryModal
          key={editingBeneficiary?.id ?? "new-ben"}
          isOpen={beneficiaryModalOpen}
          banks={banks}
          initialBeneficiary={editingBeneficiary}
          onClose={() => {
            setBeneficiaryModalOpen(false);
            setEditingBeneficiary(null);
          }}
          onSave={async (payload) => {
            const result = await saveBeneficiary(payload);
            showStatus(
              payload.id
                ? `Updated beneficiary "${payload.name}".`
                : `Added beneficiary "${payload.name}".`,
            );
            return result;
          }}
          onSaveAndCreateRule={(beneficiary) => {
            if (!beneficiary?.id) return;
            const existing = findBeneficiaryRule(beneficiary);
            setRuleModalSeed(
              existing ?? {
                name: `${beneficiary.name} Split`,
                destinationType: "beneficiary",
                beneficiaryId: beneficiary.id,
                method: "fixed",
                value: "",
              },
            );
          }}
        />
      )}

      {ruleModalSeed && (
        <SplitRuleModal
          key={
            ruleModalSeed.id ??
            `${ruleModalSeed.destinationType}-${ruleModalSeed.walletId || ruleModalSeed.beneficiaryId}`
          }
          isOpen={Boolean(ruleModalSeed)}
          initialRule={ruleModalSeed}
          existingRules={splitRules}
          walletOptions={wallets}
          beneficiaryOptions={beneficiaries}
          monthlySalary={salaryIncome.monthlySalary}
          kycApproved={isKycApproved}
          onSelectExistingRule={(existingRule) => setRuleModalSeed(existingRule)}
          onClose={() => setRuleModalSeed(null)}
          onSave={async (rulePayload) => {
            await saveSplitRule(rulePayload);
            showStatus(`Split rule "${rulePayload.name}" saved.`);
          }}
        />
      )}

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={async (txn) => {
          try {
            await transactionsService.downloadReceipt(txn);
            showStatus(`Downloaded PDF receipt ${txn.reference}.`);
          } catch (err) {
            handleActionError(err, "Unable to download receipt.");
          }
        }}
      />
    </div>
  );
}
