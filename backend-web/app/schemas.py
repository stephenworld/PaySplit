from typing import Literal
from pydantic import BaseModel, Field, field_validator


def _validate_strong_password(value: str | None) -> str | None:
    if value is None:
        return None
    if (
        len(value) < 8
        or not any(ch.isupper() for ch in value)
        or not any(ch.islower() for ch in value)
        or not any(ch.isdigit() for ch in value)
    ):
        raise ValueError(
            "Password must be at least 8 characters and include uppercase, lowercase, and a number."
        )
    return value


class SignupRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    phone: str | None = Field(default=None, max_length=24)
    dial_code: str | None = Field(default="+234", max_length=10)
    password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str | None) -> str | None:
        return _validate_strong_password(v)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False


class VerifyOtpRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    code: str = Field(min_length=6, max_length=6)
    purpose: Literal["signup", "reset", "kyc"] = "signup"


class ResendOtpRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    purpose: Literal["signup", "reset", "kyc"] = "signup"


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)


class ResetPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password_strength(cls, v: str) -> str:
        _validate_strong_password(v)
        return v


class ProfileBasicsRequest(BaseModel):
    country: str = Field(min_length=2, max_length=80)
    dial_code: str = Field(min_length=2, max_length=10)
    phone: str = Field(min_length=7, max_length=24)


class OnboardingProgressRequest(BaseModel):
    step: int = Field(ge=0, le=2)


class IdentityInitiateRequest(BaseModel):
    region: Literal["nigeria", "international"]
    method: Literal["bvn", "nin", "passport", "license"]
    id_number: str = Field(min_length=6, max_length=32)
    legal_name: str | None = Field(default=None, max_length=120)
    date_of_birth: str | None = Field(default=None, max_length=24)
    residential_address: str | None = Field(default=None, max_length=240)


class IdentityVerifyOtpRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6)


class LivenessVerifyRequest(BaseModel):
    image_data: str = Field(min_length=16)


class BankResolveRequest(BaseModel):
    bank_code: str | None = Field(default=None, max_length=24)
    bank_name: str | None = Field(default=None, max_length=120)
    account_number: str = Field(pattern=r"^\d{10}$")


def _normalize_wallet_name(value: object) -> object:
    if value is None:
        return None
    if not isinstance(value, str):
        return value
    normalized = " ".join(value.strip().split())
    if not normalized:
        raise ValueError("Wallet name is required.")
    return normalized


class WalletCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=60)
    target_amount: float = Field(default=0, ge=0)
    no_target: bool = False
    description: str = Field(default="", max_length=250)
    accent: Literal["green", "red", "purple", "blue"] = "green"

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, v: object) -> object:
        return _normalize_wallet_name(v)


class WalletUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    target_amount: float | None = Field(default=None, ge=0)
    no_target: bool | None = None
    description: str | None = Field(default=None, max_length=250)
    accent: Literal["green", "red", "purple", "blue"] | None = None

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, v: object) -> object:
        return _normalize_wallet_name(v)


class WalletMoveRequest(BaseModel):
    amount: float = Field(gt=0)
    direction: Literal["to_salary", "from_salary"]


class BeneficiaryCreateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    bank_code: str | None = Field(default=None, max_length=24)
    bank_name: str = Field(min_length=1, max_length=120)
    account_number: str = Field(pattern=r"^\d{10}$")
    category: str = Field(min_length=1, max_length=60)
    narration: str = Field(default="", max_length=250)


class BeneficiaryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    bank_code: str | None = Field(default=None, max_length=24)
    bank_name: str | None = Field(default=None, min_length=1, max_length=120)
    account_number: str | None = Field(default=None, pattern=r"^\d{10}$")
    category: str | None = Field(default=None, min_length=1, max_length=60)
    narration: str | None = Field(default=None, max_length=250)


class SplitRuleCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    priority: int = Field(default=10, ge=1, le=10)
    destination_type: Literal["wallet", "beneficiary"]
    wallet_id: int | None = None
    beneficiary_id: int | None = None
    method: Literal["fixed", "percentage"]
    value: float = Field(gt=0)
    status: Literal["active", "draft"] = "active"


class SplitRuleUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    priority: int | None = Field(default=None, ge=1, le=10)
    destination_type: Literal["wallet", "beneficiary"] | None = None
    wallet_id: int | None = None
    beneficiary_id: int | None = None
    method: Literal["fixed", "percentage"] | None = None
    value: float | None = Field(default=None, gt=0)
    status: Literal["active", "paused", "draft"] | None = None


class PartitionSetupRequest(BaseModel):
    employer: str = Field(min_length=1, max_length=120)
    currency: str = Field(default="NGN", min_length=3, max_length=6)
    monthly_salary: float = Field(gt=0)
    expected_payday: str = Field(min_length=1, max_length=12)
    payment_method_type: Literal["card", "bank"] | None = None
    payment_provider: str | None = None
    payment_bank_code: str | None = Field(default=None, max_length=24)
    payment_account_number: str | None = Field(default=None, pattern=r"^\d{10}$")
    payment_account_name: str | None = Field(default=None, max_length=120)
    payment_last4: str | None = None


class SalaryDepositRequest(BaseModel):
    amount: float = Field(gt=0)
    source: str | None = Field(default=None, max_length=120)


class ProfileUpdateRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    dial_code: str = Field(min_length=2, max_length=10)
    phone: str = Field(max_length=24)
    employer: str = Field(max_length=120)
    currency: str = Field(min_length=3, max_length=6)
    monthly_salary: float = Field(ge=0)
    expected_payday: str = Field(min_length=1, max_length=12)


class NotificationPrefUpdateItem(BaseModel):
    pref_key: str
    enabled: bool


class NotificationPrefsUpdateRequest(BaseModel):
    channel: Literal["push", "sms", "email"]
    preferences: list[NotificationPrefUpdateItem]


class ChangePasswordRequest(BaseModel):
    current_password: str | None = None
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_change_password_strength(cls, v: str) -> str:
        _validate_strong_password(v)
        return v


class SupportRequest(BaseModel):
    subject: str = Field(min_length=3, max_length=140)
    category: Literal["general", "onboarding", "splits", "transfers", "account", "other"] = "general"
    message: str = Field(min_length=10, max_length=2000)


class AdminSupportUpdateRequest(BaseModel):
    status: Literal["open", "in_progress", "resolved", "closed"] | None = None
    admin_response: str | None = Field(default=None, max_length=2000)


class CloseAccountRequest(BaseModel):
    password: str | None = None
    confirmation: str = Field(min_length=1, max_length=32)


class AdminStatusUpdateRequest(BaseModel):
    account_status: Literal["active", "suspended"] | None = None
    kyc_status: Literal[
        "not_started",
        "in_progress",
        "pending_review",
        "action_required",
        "approved",
        "rejected",
        "reverification_required",
    ] | None = None
    rejection_reason: str | None = Field(default=None, max_length=500)


class AdminPaySalaryRequest(BaseModel):
    amount: float = Field(gt=0)
    source: str | None = Field(default=None, max_length=120)


class AdminDestinationStatusRequest(BaseModel):
    status: Literal["active", "paused"]


class AdminSettingsUpdateRequest(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    last_name: str | None = Field(default=None, min_length=1, max_length=80)
    dial_code: str | None = Field(default=None, min_length=2, max_length=10)
    phone: str | None = Field(default=None, max_length=24)
    transfer_fee_ngn: float | None = Field(default=None, ge=0)
    min_salary_payin_ngn: float | None = Field(default=None, gt=0)
    max_salary_payin_ngn: float | None = Field(default=None, gt=0)
    require_kyc_for_splits: bool | None = None


class PaystackInitializeRequest(BaseModel):
    amount: float = Field(gt=0, le=100_000_000)
    callback_url: str | None = Field(default=None, max_length=500)


class DvaProvisionRequest(BaseModel):
    preferred_bank: str | None = Field(default=None, max_length=64)
