import datetime
import math
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
import models

router = APIRouter(prefix="/api", tags=["Profile & Tax"])
ALLOWED_CURRENCIES = {"USD", "BDT", "EUR", "GBP"}


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    phone_number: Optional[str] = None
    avatar_url: Optional[str] = None
    base_currency: Optional[str] = None
    theme: Optional[str] = None
    email_notifications: Optional[bool] = None


class TaxProfileUpdate(BaseModel):
    tax_year: int = 2026
    estimated_annual_gross: float


class SalaryLogRequest(BaseModel):
    gross_amount: float
    title: str = "Monthly Salary"
    date: Optional[datetime.datetime] = None


def compute_bdt_progressive_tax(annual_gross: Decimal) -> Decimal:
    slabs = [
        (Decimal("350000"), Decimal("0.00")),
        (Decimal("100000"), Decimal("0.05")),
        (Decimal("400000"), Decimal("0.10")),
        (Decimal("500000"), Decimal("0.15")),
        (Decimal("500000"), Decimal("0.20")),
    ]
    remaining = annual_gross
    tax = Decimal("0.00")
    for width, rate in slabs:
        if remaining <= 0:
            break
        taxable = min(remaining, width)
        tax += taxable * rate
        remaining -= taxable
    if remaining > 0:
        tax += remaining * Decimal("0.25")
    return tax.quantize(Decimal("0.01"))


@router.get("/profile/settings")
def get_profile_settings(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    settings = db.query(models.ProfileSettings).filter(
        models.ProfileSettings.user_id == current_user.id
    ).first()
    if not settings:
        settings = models.ProfileSettings(user_id=current_user.id)
        db.add(settings)
        db.commit()
        db.refresh(settings)

    return {
        "name": current_user.name,
        "email": current_user.email,
        "phone_number": settings.phone_number,
        "avatar_url": settings.avatar_url,
        "base_currency": settings.base_currency,
        "theme": settings.theme,
        "email_notifications": settings.email_notifications,
    }


@router.put("/profile/settings")
def update_profile_settings(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    settings = db.query(models.ProfileSettings).filter(
        models.ProfileSettings.user_id == current_user.id
    ).first()
    if not settings:
        settings = models.ProfileSettings(user_id=current_user.id)
        db.add(settings)

    if payload.name is not None:
        current_user.name = payload.name.strip()[:100]
    if payload.phone_number is not None:
        settings.phone_number = payload.phone_number.strip()[:30]
    if payload.avatar_url is not None:
        clean_url = payload.avatar_url.strip()
        if clean_url and (not clean_url.startswith("https://") or len(clean_url) > 500):
            raise HTTPException(status_code=400, detail="Avatar URL must use HTTPS and be under 500 characters.")
        settings.avatar_url = clean_url or None
    if payload.base_currency is not None:
        code = payload.base_currency.strip().upper()
        if code not in ALLOWED_CURRENCIES:
            raise HTTPException(status_code=400, detail="Unsupported currency.")
        settings.base_currency = code
        current_user.currency = code
    if payload.theme is not None:
        settings.theme = payload.theme.strip()[:20]
    if payload.email_notifications is not None:
        settings.email_notifications = payload.email_notifications

    db.commit()
    return {"message": "Profile settings updated"}


@router.get("/tax/profile")
def get_tax_profile(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    if not tp:
        tp = models.TaxProfile(user_id=current_user.id, tax_year=2026)
        db.add(tp)
        db.commit()
        db.refresh(tp)

    gross = Decimal(str(tp.estimated_annual_gross or 0))
    estimated_liability = compute_bdt_progressive_tax(gross)
    effective_rate = round(float((estimated_liability / gross) * 100), 2) if gross > 0 else 0.0

    return {
        "tax_year": tp.tax_year,
        "estimated_annual_gross": float(gross),
        "estimated_annual_tax": float(estimated_liability),
        "effective_tax_rate_pct": effective_rate,
        "total_tax_withheld": float(tp.total_tax_withheld or 0),
    }


@router.put("/tax/profile")
def update_tax_profile(
    payload: TaxProfileUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if payload.tax_year < 2000 or payload.tax_year > 2100:
        raise HTTPException(status_code=400, detail="Invalid tax year.")
    if not math.isfinite(payload.estimated_annual_gross) or payload.estimated_annual_gross < 0 or payload.estimated_annual_gross > 10_000_000_000:
        raise HTTPException(status_code=400, detail="Invalid estimated annual gross income.")

    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    if not tp:
        tp = models.TaxProfile(user_id=current_user.id)
        db.add(tp)

    tp.tax_year = payload.tax_year
    tp.estimated_annual_gross = Decimal(str(payload.estimated_annual_gross))
    db.commit()
    return {"message": "Tax profile updated"}


@router.post("/tax/log-salary")
def log_salary_with_withholding(
    payload: SalaryLogRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not math.isfinite(payload.gross_amount) or payload.gross_amount <= 0 or payload.gross_amount > 1_000_000_000:
        raise HTTPException(status_code=400, detail="Gross salary must be a positive number.")

    title = payload.title.strip()[:120] or "Monthly Salary"
    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    gross_pay = Decimal(str(payload.gross_amount))
    annual_est = Decimal(str(tp.estimated_annual_gross)) if (tp and tp.estimated_annual_gross) else (gross_pay * Decimal("12"))

    annual_tax = compute_bdt_progressive_tax(annual_est)
    effective_rate = (annual_tax / annual_est) if annual_est > 0 else Decimal("0.00")
    tax_deducted = (gross_pay * effective_rate).quantize(Decimal("0.01"))
    net_take_home = (gross_pay - tax_deducted).quantize(Decimal("0.01"))
    tx_time = payload.date or datetime.datetime.utcnow()

    db.execute(
        text(
            "INSERT INTO transactions (user_id, amount, title, category, type, date) "
            "VALUES (:u, :a, :t, 'Salary', CAST('INCOME' AS transactiontype), :d)"
        ),
        {"u": current_user.id, "a": float(gross_pay), "t": title, "d": tx_time},
    )

    if tax_deducted > 0:
        db.execute(
            text(
                "INSERT INTO transactions (user_id, amount, title, category, type, date) "
                "VALUES (:u, :a, 'Automated Income Tax Withholding', 'Tax', CAST('EXPENSE' AS transactiontype), :d)"
            ),
            {"u": current_user.id, "a": float(tax_deducted), "d": tx_time},
        )
        if tp:
            tp.total_tax_withheld = Decimal(str(tp.total_tax_withheld or 0)) + tax_deducted

    db.commit()
    return {
        "gross_salary": float(gross_pay),
        "effective_tax_rate_pct": round(float(effective_rate * 100), 2),
        "tax_withheld": float(tax_deducted),
        "net_take_home": float(net_take_home),
    }
