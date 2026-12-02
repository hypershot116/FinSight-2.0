import datetime
import json
import math
from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
import models

router = APIRouter(prefix="/api", tags=["Profile & Tax"])
ALLOWED_CURRENCIES = {"USD", "BDT", "EUR", "GBP"}

COUNTRY_TAX_PRESETS: Dict[str, Dict[str, Any]] = {
    "BD": {
        "name": "Bangladesh (FY 2026–27)",
        "currency": "BDT",
        "slabs": [
            {"label": "Tax-Free Threshold", "width": 400000, "rate": 0.0},
            {"label": "Slab 2", "width": 300000, "rate": 10.0},
            {"label": "Slab 3", "width": 400000, "rate": 15.0},
            {"label": "Slab 4", "width": 500000, "rate": 20.0},
            {"label": "Slab 5", "width": 2000000, "rate": 25.0},
            {"label": "Top Bracket", "width": None, "rate": 30.0},
        ],
    },
    "US": {
        "name": "United States (2026 Federal Single)",
        "currency": "USD",
        "slabs": [
            {"label": "Standard Deduction", "width": 16100, "rate": 0.0},
            {"label": "10% Bracket", "width": 12400, "rate": 10.0},
            {"label": "12% Bracket", "width": 38000, "rate": 12.0},
            {"label": "22% Bracket", "width": 55300, "rate": 22.0},
            {"label": "24% Bracket", "width": 96075, "rate": 24.0},
            {"label": "32% Bracket", "width": 54450, "rate": 32.0},
            {"label": "35% Bracket", "width": 384375, "rate": 35.0},
            {"label": "37% Top Bracket", "width": None, "rate": 37.0},
        ],
    },
    "UK": {
        "name": "United Kingdom (2026–27 HMRC)",
        "currency": "GBP",
        "slabs": [
            {"label": "Personal Allowance", "width": 12570, "rate": 0.0},
            {"label": "Basic Rate", "width": 37700, "rate": 20.0},
            {"label": "Higher Rate", "width": 74870, "rate": 40.0},
            {"label": "Additional Rate", "width": None, "rate": 45.0},
        ],
    },
    "DE": {
        "name": "Germany (2026 Progressive)",
        "currency": "EUR",
        "slabs": [
            {"label": "Grundfreibetrag (Tax-Free)", "width": 12348, "rate": 0.0},
            {"label": "Entry Progressive Zone", "width": 5451, "rate": 14.0},
            {"label": "Upper Progressive Zone", "width": 51999, "rate": 24.0},
            {"label": "42% Bracket", "width": 208027, "rate": 42.0},
            {"label": "45% Top Bracket", "width": None, "rate": 45.0},
        ],
    },
}


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    phone_number: Optional[str] = None
    avatar_url: Optional[str] = None
    base_currency: Optional[str] = None
    theme: Optional[str] = None
    email_notifications: Optional[bool] = None


class TaxSlabItem(BaseModel):
    label: Optional[str] = None
    width: Optional[float] = None  # None = unlimited remaining income
    rate: float  # percentage 0..100


class TaxProfileUpdate(BaseModel):
    tax_year: int = 2026
    country_code: str = "BD"
    estimated_annual_gross: float
    slabs: Optional[List[TaxSlabItem]] = None


class SalaryLogRequest(BaseModel):
    gross_amount: float
    title: str = "Monthly Salary"
    date: Optional[datetime.datetime] = None


def _ensure_tax_columns(db: Session):
    try:
        dialect = db.bind.dialect.name if db.bind else ""
        if dialect == "postgresql":
            db.execute(text("ALTER TABLE tax_profiles ADD COLUMN IF NOT EXISTS country_code VARCHAR DEFAULT 'BD'"))
            db.execute(text("ALTER TABLE tax_profiles ADD COLUMN IF NOT EXISTS slabs_json TEXT"))
            db.commit()
    except Exception:
        db.rollback()


def _resolve_slabs(tp: models.TaxProfile) -> List[Dict[str, Any]]:
    if tp.slabs_json:
        try:
            parsed = json.loads(tp.slabs_json)
            if isinstance(parsed, list) and len(parsed) > 0:
                return parsed
        except Exception:
            pass
    code = (tp.country_code or "BD").upper()
    preset = COUNTRY_TAX_PRESETS.get(code) or COUNTRY_TAX_PRESETS["BD"]
    return preset["slabs"]


def compute_progressive_tax(annual_gross: Decimal, slabs: List[Dict[str, Any]]) -> Dict[str, Any]:
    remaining = max(Decimal("0.00"), annual_gross)
    total_tax = Decimal("0.00")
    breakdown = []

    for idx, slab in enumerate(slabs):
        label = slab.get("label") or f"Bracket {idx + 1}"
        raw_width = slab.get("width")
        rate_pct = Decimal(str(slab.get("rate", 0)))
        rate_dec = rate_pct / Decimal("100")

        if remaining <= 0:
            taxable = Decimal("0.00")
        elif raw_width is None or Decimal(str(raw_width)) <= 0:
            taxable = remaining
        else:
            taxable = min(remaining, Decimal(str(raw_width)))

        slab_tax = (taxable * rate_dec).quantize(Decimal("0.01"))
        total_tax += slab_tax
        remaining -= taxable

        breakdown.append({
            "label": label,
            "width": float(raw_width) if raw_width is not None else None,
            "rate": float(rate_pct),
            "taxable_amount": float(taxable.quantize(Decimal("0.01"))),
            "tax_amount": float(slab_tax),
        })

    return {
        "total_tax": total_tax.quantize(Decimal("0.01")),
        "breakdown": breakdown,
    }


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
    _ensure_tax_columns(db)
    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    if not tp:
        tp = models.TaxProfile(user_id=current_user.id, tax_year=2026, country_code="BD")
        db.add(tp)
        db.commit()
        db.refresh(tp)

    gross = Decimal(str(tp.estimated_annual_gross or 0))
    slabs = _resolve_slabs(tp)
    calc = compute_progressive_tax(gross, slabs)
    estimated_liability = calc["total_tax"]
    effective_rate = round(float((estimated_liability / gross) * 100), 2) if gross > 0 else 0.0

    return {
        "tax_year": tp.tax_year,
        "country_code": (tp.country_code or "BD").upper(),
        "estimated_annual_gross": float(gross),
        "estimated_annual_tax": float(estimated_liability),
        "effective_tax_rate_pct": effective_rate,
        "total_tax_withheld": float(tp.total_tax_withheld or 0),
        "slabs": slabs,
        "breakdown": calc["breakdown"],
        "presets": COUNTRY_TAX_PRESETS,
    }


@router.put("/tax/profile")
def update_tax_profile(
    payload: TaxProfileUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _ensure_tax_columns(db)
    if payload.tax_year < 2000 or payload.tax_year > 2100:
        raise HTTPException(status_code=400, detail="Invalid tax year.")
    if not math.isfinite(payload.estimated_annual_gross) or payload.estimated_annual_gross < 0 or payload.estimated_annual_gross > 10_000_000_000:
        raise HTTPException(status_code=400, detail="Invalid estimated annual gross income.")

    code = (payload.country_code or "BD").strip().upper()[:20]
    cleaned_slabs: Optional[List[Dict[str, Any]]] = None

    if payload.slabs is not None:
        if len(payload.slabs) == 0 or len(payload.slabs) > 15:
            raise HTTPException(status_code=400, detail="Provide between 1 and 15 tax brackets.")
        cleaned_slabs = []
        for idx, item in enumerate(payload.slabs):
            if not math.isfinite(item.rate) or item.rate < 0 or item.rate > 100:
                raise HTTPException(status_code=400, detail=f"Bracket {idx + 1} rate must be between 0% and 100%.")
            width_val: Optional[float] = None
            if item.width is not None:
                if not math.isfinite(item.width) or item.width <= 0 or item.width > 10_000_000_000:
                    raise HTTPException(status_code=400, detail=f"Bracket {idx + 1} width must be a positive number.")
                width_val = float(item.width)
            cleaned_slabs.append({
                "label": (item.label or f"Bracket {idx + 1}").strip()[:60],
                "width": width_val,
                "rate": round(float(item.rate), 4),
            })
        # Ensure the final bracket catches all remaining income
        cleaned_slabs[-1]["width"] = None

    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    if not tp:
        tp = models.TaxProfile(user_id=current_user.id)
        db.add(tp)

    tp.tax_year = payload.tax_year
    tp.country_code = code
    tp.estimated_annual_gross = Decimal(str(payload.estimated_annual_gross))
    if cleaned_slabs is not None:
        tp.slabs_json = json.dumps(cleaned_slabs)

    db.commit()
    return {"message": "Tax profile and brackets updated"}


@router.post("/tax/log-salary")
def log_salary_with_withholding(
    payload: SalaryLogRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _ensure_tax_columns(db)
    if not math.isfinite(payload.gross_amount) or payload.gross_amount <= 0 or payload.gross_amount > 1_000_000_000:
        raise HTTPException(status_code=400, detail="Gross salary must be a positive number.")

    title = payload.title.strip()[:120] or "Monthly Salary"
    tp = db.query(models.TaxProfile).filter(models.TaxProfile.user_id == current_user.id).first()
    gross_pay = Decimal(str(payload.gross_amount))
    annual_est = Decimal(str(tp.estimated_annual_gross)) if (tp and tp.estimated_annual_gross) else (gross_pay * Decimal("12"))

    slabs = _resolve_slabs(tp) if tp else COUNTRY_TAX_PRESETS["BD"]["slabs"]
    calc = compute_progressive_tax(annual_est, slabs)
    annual_tax = calc["total_tax"]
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
