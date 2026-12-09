from typing import Literal
from pydantic import BaseModel, Field


class SignupRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    password: str | None = Field(default=None, min_length=8, max_length=128)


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


class ProfileBasicsRequest(BaseModel):
    country: str = Field(min_length=2, max_length=80)
    dial_code: str = Field(min_length=2, max_length=10)
    phone: str = Field(min_length=7, max_length=24)


class IdentityInitiateRequest(BaseModel):
    region: Literal["nigeria", "international"]
    method: Literal["bvn", "nin", "passport", "license"]
    id_number: str = Field(min_length=6, max_length=32)


class IdentityVerifyOtpRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6)


class LivenessVerifyRequest(BaseModel):
    image_data: str | None = None


class BankResolveRequest(BaseModel):
    bank_name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(pattern=r"^\d{10}$")


class WalletCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=60)
    target_amount: float = Field(default=0, ge=0)
    no_target: bool = False
    accent: Literal["green", "red", "purple", "blue"] = "green"


class WalletUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    target_amount: float | None = Field(default=None, ge=0)
    no_target: bool | None = None
    accent: Literal["green", "red", "purple", "blue"] | None = None


class WalletMoveRequest(BaseModel):
    amount: float = Field(gt=0)
    direction: Literal["to_salary", "from_salary"]


class BeneficiaryCreateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    bank_name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(pattern=r"^\d{10}$")
    category: str = Field(min_length=1, max_length=60)
    narration: str = Field(default="", max_length=250)


class BeneficiaryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    bank_name: str | None = Field(default=None, min_length=2, max_length=120)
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


class SplitRuleUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    priority: int | None = Field(default=None, ge=1, le=10)
    destination_type: Literal["wallet", "beneficiary"] | None = None
    wallet_id: int | None = None
    beneficiary_id: int | None = None
    method: Literal["fixed", "percentage"] | None = None
    value: float | None = Field(default=None, gt=0)


class PartitionSetupRequest(BaseModel):
    employer: str = Field(min_length=1, max_length=120)
    currency: str = Field(default="NGN", min_length=3, max_length=6)
    monthly_salary: float = Field(gt=0)
    expected_payday: str = Field(min_length=1, max_length=12)
    payment_method_type: Literal["card", "bank"] | None = None
    payment_provider: str | None = None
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
