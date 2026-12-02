import math
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator

ALLOWED_CURRENCIES = {"BDT", "USD", "EUR", "GBP"}
ALLOWED_TX_TYPES = {"INCOME", "EXPENSE"}


class UserCreate(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    name: Optional[str] = None
    currency: str = "USD"
    is_admin: bool = False
    is_master_admin: bool = False

    class Config:
        from_attributes = True


class CurrencyUpdate(BaseModel):
    currency: str

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, v: str) -> str:
        code = v.strip().upper()
        if code not in ALLOWED_CURRENCIES:
            raise ValueError(f"Unsupported currency. Allowed: {', '.join(sorted(ALLOWED_CURRENCIES))}")
        return code


class Token(BaseModel):
    access_token: str
    token_type: str


class TransactionCreate(BaseModel):
    amount: float
    title: str
    category: str
    type: str
    date: Optional[datetime] = None

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, v: float) -> float:
        if not math.isfinite(v) or v <= 0 or v > 1_000_000_000:
            raise ValueError("Amount must be a finite number greater than 0 and up to 1,000,000,000.")
        return round(float(v), 2)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Title cannot be empty.")
        return cleaned[:160]

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Category cannot be empty.")
        return cleaned[:50]

    @field_validator("type")
    @classmethod
    def validate_type(cls, v: str) -> str:
        normalized = v.strip().upper()
        if normalized not in ALLOWED_TX_TYPES:
            raise ValueError("Transaction type must be INCOME or EXPENSE.")
        return normalized


class TransactionResponse(BaseModel):
    id: int
    user_id: int
    amount: float
    title: str
    category: str
    type: str
    date: datetime

    class Config:
        from_attributes = True


class BulkTransactionCreate(BaseModel):
    transactions: List[TransactionCreate] = Field(..., max_length=500)


class BudgetUpsert(BaseModel):
    category: str
    monthly_limit: float

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Category cannot be empty.")
        return cleaned[:50]

    @field_validator("monthly_limit")
    @classmethod
    def validate_limit(cls, v: float) -> float:
        if not math.isfinite(v) or v <= 0 or v > 1_000_000_000:
            raise ValueError("Monthly limit must be a finite number greater than 0.")
        return round(float(v), 2)


class BudgetResponse(BaseModel):
    id: int
    category: str
    monthly_limit: float

    class Config:
        from_attributes = True
