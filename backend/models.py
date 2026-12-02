from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Boolean, UniqueConstraint
from sqlalchemy.orm import declarative_base, relationship
from datetime import datetime

Base = declarative_base()


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    location = Column(String, nullable=True)
    currency = Column(String, default="USD", nullable=False)
    is_active = Column(Boolean, default=False)
    is_admin = Column(Boolean, default=False)
    is_master_admin = Column(Boolean, default=False)
    otp_code = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    transactions = relationship("Transaction", back_populates="owner")
    budgets = relationship("Budget", back_populates="owner")


class Transaction(Base):
    __tablename__ = "transactions"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    title = Column(String, nullable=False)
    category = Column(String, nullable=False)
    type = Column(String, nullable=False)
    date = Column(DateTime, default=datetime.utcnow)
    owner = relationship("User", back_populates="transactions")


class Budget(Base):
    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("user_id", "category", name="uq_user_category_budget"),)
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    category = Column(String, nullable=False)
    monthly_limit = Column(Float, nullable=False)
    owner = relationship("User", back_populates="budgets")


# --- PHASE 5: WEALTH MANAGEMENT, IDENTITY & HYBRID RAG ---
import datetime as _dt
from sqlalchemy import Numeric, Text, DateTime, Boolean
from pgvector.sqlalchemy import VECTOR

class Account(Base):
    __tablename__ = "accounts"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    institution = Column(String, nullable=False)
    account_type = Column(String, nullable=False)
    balance = Column(Numeric(12, 2), default=0.00)
    credit_limit = Column(Numeric(12, 2), nullable=True)
    interest_rate = Column(Numeric(5, 2), nullable=True)
    maturity_date = Column(DateTime, nullable=True)

class Loan(Base):
    __tablename__ = "loans"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    loan_type = Column(String, nullable=False)
    name = Column(String, nullable=False)
    principal = Column(Numeric(12, 2), nullable=False)
    remaining_balance = Column(Numeric(12, 2), nullable=False)
    apr = Column(Numeric(5, 2), nullable=False)
    term_months = Column(Integer, nullable=False)
    monthly_emi = Column(Numeric(12, 2), nullable=False)

class TaxProfile(Base):
    __tablename__ = "tax_profiles"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    tax_year = Column(Integer, default=2026)
    country_code = Column(String, default="BD")
    estimated_annual_gross = Column(Numeric(12, 2), default=0.00)
    total_tax_withheld = Column(Numeric(12, 2), default=0.00)
    slabs_json = Column(Text, nullable=True)

class ProfileSettings(Base):
    __tablename__ = "profile_settings"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    phone_number = Column(String, nullable=True)
    avatar_url = Column(String, nullable=True)
    base_currency = Column(String, default="BDT")
    theme = Column(String, default="system")
    email_notifications = Column(Boolean, default=True)

class DocumentChunk(Base):
    __tablename__ = "document_chunks"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    source_filename = Column(String, nullable=False)
    doc_category = Column(String, default="RECEIPT")
    chunk_text = Column(Text, nullable=False)
    embedding = Column(VECTOR(768), nullable=True)
    created_at = Column(DateTime, default=_dt.datetime.utcnow)
