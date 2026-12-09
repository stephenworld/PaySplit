import { useMemo, useState } from "react";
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

function downloadReceiptCsv(txn) {
  const csv = [
    "Reference,Destination,Type,Category,Date,Status,Amount",
    [
      txn.reference,
      `"${txn.destination.replace(/"/g, '""')}"`,
      txn.destinationType,
      txn.category,
      `"${txn.date}"`,
      txn.status,
      txn.direction === "inflow" ? txn.amount : -txn.amount,
    ].join(","),
  ].join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${txn.reference.toLowerCase()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function Destinations() {
  const {
    dashboardState,
    addWallet,
    moveWalletFunds,
    saveBeneficiary,
    toggleBeneficiaryStatus,
    deleteBeneficiary,
    saveSplitRule,
  } = useOutletContext();

  const {
    destinationWallets,
    beneficiaries,
    splitRules,
    transactions,
    salaryIncome,
  } = dashboardState;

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

  const selectedWallet = useMemo(
    () => destinationWallets.find((w) => w.id === selectedWalletId) ?? null,
    [destinationWallets, selectedWalletId],
  );

  const selectedBeneficiary = useMemo(
    () => beneficiaries.find((b) => b.id === selectedBeneficiaryId) ?? null,
    [beneficiaries, selectedBeneficiaryId],
  );

  const findLinkedRule = (targetName) =>
    splitRules.find((rule) =>
      rule.destination.toLowerCase().includes(targetName.toLowerCase()),
    ) ?? null;

  const showStatus = (msg) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(""), 3000);
  };

  const detailLabel = selectedWallet?.name ?? selectedBeneficiary?.name ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
      {/* Header & Breadcrumb */}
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

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
        >
          {statusMessage}
        </div>
      )}

      {/* Main Content Card */}
      <div className="rounded-3xl border border-[#EAECF0] bg-white p-5 sm:p-6">
        {selectedWallet ? (
          <WalletDetailView
            wallet={selectedWallet}
            linkedRule={findLinkedRule(selectedWallet.name)}
            transactions={transactions}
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
                  destination: `${wallet.name} (wallet)`,
                  method: "percentage",
                  value: wallet.linkedRulePercent || 10,
                },
              );
            }}
            onSelectTransaction={setSelectedTxn}
          />
        ) : selectedBeneficiary ? (
          <BeneficiaryDetailView
            beneficiary={selectedBeneficiary}
            linkedRule={findLinkedRule(selectedBeneficiary.name)}
            transactions={transactions}
            onBack={() => setSelectedBeneficiaryId(null)}
            onToggleStatus={toggleBeneficiaryStatus}
            onReconfigureRule={(beneficiary, existingRule) => {
              setRuleModalSeed(
                existingRule ?? {
                  name: `${beneficiary.name} Allowance`,
                  destinationType: "beneficiary",
                  destination: `${beneficiary.name} (${beneficiary.bankName})`,
                  method: "percentage",
                  value: beneficiary.linkedRulePercent || 10,
                },
              );
            }}
            onExportTransfer={(txn) => {
              downloadReceiptCsv(txn);
              showStatus(`Exported receipt ${txn.reference}.`);
            }}
            onSelectTransaction={setSelectedTxn}
          />
        ) : (
          <div className="space-y-5">
            {/* Top Bar: Wallets / Beneficiary Toggle + Primary CTA */}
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
                wallets={destinationWallets}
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
                onToggleStatus={toggleBeneficiaryStatus}
                onDeleteBeneficiary={deleteBeneficiary}
              />
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Wallet Modal */}
      {walletModalOpen && (
        <CreateWalletModal
          key={editingWallet?.id ?? "new-wallet"}
          isOpen={walletModalOpen}
          initialWallet={editingWallet}
          onClose={() => {
            setWalletModalOpen(false);
            setEditingWallet(null);
          }}
          onCreate={(payload) => {
            const result = addWallet(payload);
            showStatus(
              payload.id
                ? `Updated wallet "${payload.name}".`
                : `Created wallet "${payload.name}".`,
            );
            return result;
          }}
          onCreateAndRule={(wallet) => {
            setRuleModalSeed({
              name: `${wallet.name} Rule`,
              destinationType: "wallet",
              destination: `${wallet.name} (wallet)`,
              method: "fixed",
              value: "",
            });
          }}
        />
      )}

      {/* Move Wallet Funds Modal */}
      {moveModalWallet && (
        <MoveFundsModal
          isOpen={Boolean(moveModalWallet)}
          wallet={moveModalWallet}
          onClose={() => setMoveModalWallet(null)}
          onMove={(movePayload) => {
            moveWalletFunds(movePayload);
            showStatus("Funds transfer recorded successfully.");
          }}
        />
      )}

      {/* Add / Edit Beneficiary Modal */}
      {beneficiaryModalOpen && (
        <BeneficiaryModal
          key={editingBeneficiary?.id ?? "new-ben"}
          isOpen={beneficiaryModalOpen}
          initialBeneficiary={editingBeneficiary}
          onClose={() => {
            setBeneficiaryModalOpen(false);
            setEditingBeneficiary(null);
          }}
          onSave={(payload) => {
            const result = saveBeneficiary(payload);
            showStatus(
              payload.id
                ? `Updated beneficiary "${payload.name}".`
                : `Added beneficiary "${payload.name}".`,
            );
            return result;
          }}
          onSaveAndCreateRule={(beneficiary) => {
            setRuleModalSeed({
              name: `${beneficiary.name} Split`,
              destinationType: "beneficiary",
              destination: `${beneficiary.name} (${beneficiary.bankName})`,
              method: "fixed",
              value: "",
            });
          }}
        />
      )}

      {/* Linked / Quick Create Split Rule Modal */}
      {ruleModalSeed && (
        <SplitRuleModal
          key={ruleModalSeed.id ?? ruleModalSeed.destination}
          isOpen={Boolean(ruleModalSeed)}
          initialRule={ruleModalSeed}
          existingRules={splitRules}
          walletOptions={destinationWallets}
          beneficiaryOptions={beneficiaries}
          monthlySalary={salaryIncome.monthlySalary}
          onClose={() => setRuleModalSeed(null)}
          onSave={(rulePayload) => {
            saveSplitRule(rulePayload);
            showStatus(`Split rule "${rulePayload.name}" saved.`);
          }}
        />
      )}

      {/* Transaction Details Drawer */}
      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={(txn) => {
          downloadReceiptCsv(txn);
          showStatus(`Exported receipt ${txn.reference}.`);
        }}
      />
    </div>
  );
}
