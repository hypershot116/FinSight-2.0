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

router = APIRouter(prefix="/api/wealth", tags=["Wealth Management"])

ALLOWED_ACCOUNT_TYPES = {"SAVINGS", "CHECKING", "CREDIT", "FDR"}
ALLOWED_LOAN_TYPES = {"AUTO", "MORTGAGE", "PERSONAL"}


def _require_finite(val: float, label: str, min_val: Optional[float] = None, max_val: float = 10_000_000_000):
    if not math.isfinite(val) or val > max_val or (min_val is not None and val < min_val):
        raise HTTPException(status_code=400, detail=f"Invalid {label}.")


class AccountCreate(BaseModel):
    institution: str
    account_type: str
    balance: float = 0.0
    credit_limit: Optional[float] = None
    interest_rate: Optional[float] = None
    maturity_date: Optional[datetime.datetime] = None


class LoanCreate(BaseModel):
    loan_type: str
    name: str
    principal: float
    remaining_balance: float
    apr: float
    term_months: int
    monthly_emi: float


class LoanPaymentRequest(BaseModel):
    amount: Optional[float] = None


@router.get("/overview")
def get_wealth_overview(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    accounts = db.query(models.Account).filter(models.Account.user_id == current_user.id).all()
    loans = db.query(models.Loan).filter(models.Loan.user_id == current_user.id).all()

    liquid_assets = Decimal("0.00")
    credit_debt = Decimal("0.00")
    formatted_accounts = []

    for acc in accounts:
        bal = Decimal(str(acc.balance or 0))
        acc_type = acc.account_type.upper()
        utilization = None
        projected_maturity_value = None

        if acc_type == "CREDIT":
            credit_debt += bal
            if acc.credit_limit and Decimal(str(acc.credit_limit)) > 0:
                utilization = round(float((bal / Decimal(str(acc.credit_limit))) * 100), 2)
        else:
            liquid_assets += bal
            if acc_type == "FDR" and acc.interest_rate:
                rate = Decimal(str(acc.interest_rate)) / Decimal("100")
                projected_maturity_value = round(float(bal * (Decimal("1") + rate)), 2)

        formatted_accounts.append({
            "id": acc.id,
            "institution": acc.institution,
            "account_type": acc_type,
            "balance": float(bal),
            "credit_limit": float(acc.credit_limit) if acc.credit_limit is not None else None,
            "utilization_pct": utilization,
            "utilization_warning": bool(utilization is not None and utilization >= 30.0),
            "interest_rate": float(acc.interest_rate) if acc.interest_rate is not None else None,
            "maturity_date": acc.maturity_date.isoformat() if acc.maturity_date else None,
            "projected_maturity_value": projected_maturity_value,
        })

    loan_debt = Decimal("0.00")
    formatted_loans = []
    for ln in loans:
        rem = Decimal(str(ln.remaining_balance or 0))
        orig = Decimal(str(ln.principal or 1))
        loan_debt += rem
        paid_pct = round(float(((orig - rem) / orig) * 100), 2) if orig > 0 else 0.0
        formatted_loans.append({
            "id": ln.id,
            "loan_type": ln.loan_type,
            "name": ln.name,
            "principal": float(orig),
            "remaining_balance": float(rem),
            "apr": float(ln.apr),
            "term_months": ln.term_months,
            "monthly_emi": float(ln.monthly_emi),
            "paid_off_pct": max(0.0, paid_pct),
        })

    total_liabilities = credit_debt + loan_debt
    net_worth = liquid_assets - total_liabilities

    return {
        "summary": {
            "total_assets": round(float(liquid_assets), 2),
            "credit_card_debt": round(float(credit_debt), 2),
            "loan_debt": round(float(loan_debt), 2),
            "total_liabilities": round(float(total_liabilities), 2),
            "net_worth": round(float(net_worth), 2),
        },
        "accounts": formatted_accounts,
        "loans": formatted_loans,
    }


@router.post("/accounts")
def create_account(
    payload: AccountCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    institution = payload.institution.strip()[:100]
    acc_type = payload.account_type.strip().upper()
    if not institution:
        raise HTTPException(status_code=400, detail="Institution name is required.")
    if acc_type not in ALLOWED_ACCOUNT_TYPES:
        raise HTTPException(status_code=400, detail="Invalid account type.")
    _require_finite(payload.balance, "balance", min_val=0.0 if acc_type != "CHECKING" else -10_000_000.0)
    if payload.credit_limit is not None:
        _require_finite(payload.credit_limit, "credit limit", min_val=0.01)
    if payload.interest_rate is not None:
        _require_finite(payload.interest_rate, "interest rate", min_val=0.0, max_val=100.0)

    acc = models.Account(
        user_id=current_user.id,
        institution=institution,
        account_type=acc_type,
        balance=Decimal(str(payload.balance)),
        credit_limit=Decimal(str(payload.credit_limit)) if payload.credit_limit is not None else None,
        interest_rate=Decimal(str(payload.interest_rate)) if payload.interest_rate is not None else None,
        maturity_date=payload.maturity_date,
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return {"id": acc.id, "message": "Account added"}


@router.delete("/accounts/{account_id}")
def delete_account(
    account_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    acc = db.query(models.Account).filter(
        models.Account.id == account_id, models.Account.user_id == current_user.id
    ).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Account not found")
    db.delete(acc)
    db.commit()
    return {"message": "Account removed"}


@router.post("/loans")
def create_loan(
    payload: LoanCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    loan_type = payload.loan_type.strip().upper()
    name = payload.name.strip()[:100]
    if loan_type not in ALLOWED_LOAN_TYPES:
        raise HTTPException(status_code=400, detail="Invalid loan type.")
    if not name:
        raise HTTPException(status_code=400, detail="Loan name is required.")
    _require_finite(payload.principal, "principal", min_val=0.01)
    _require_finite(payload.remaining_balance, "remaining balance", min_val=0.0)
    _require_finite(payload.apr, "APR", min_val=0.0, max_val=100.0)
    _require_finite(payload.monthly_emi, "monthly EMI", min_val=0.01)
    if payload.term_months < 1 or payload.term_months > 600:
        raise HTTPException(status_code=400, detail="Term months must be between 1 and 600.")

    loan = models.Loan(
        user_id=current_user.id,
        loan_type=loan_type,
        name=name,
        principal=Decimal(str(payload.principal)),
        remaining_balance=Decimal(str(payload.remaining_balance)),
        apr=Decimal(str(payload.apr)),
        term_months=payload.term_months,
        monthly_emi=Decimal(str(payload.monthly_emi)),
    )
    db.add(loan)
    db.commit()
    db.refresh(loan)
    return {"id": loan.id, "message": "Loan created"}


@router.post("/loans/{loan_id}/pay")
def record_loan_payment(
    loan_id: int,
    payload: LoanPaymentRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    loan = db.query(models.Loan).filter(
        models.Loan.id == loan_id, models.Loan.user_id == current_user.id
    ).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")

    rem = Decimal(str(loan.remaining_balance))
    if rem <= 0:
        raise HTTPException(status_code=400, detail="Loan is already paid off")

    if payload.amount is not None:
        _require_finite(payload.amount, "payment amount", min_val=0.01)
        payment = Decimal(str(payload.amount))
    else:
        payment = Decimal(str(loan.monthly_emi))

    monthly_rate = (Decimal(str(loan.apr)) / Decimal("100")) / Decimal("12")
    interest_paid = (rem * monthly_rate).quantize(Decimal("0.01"))
    principal_paid = max(Decimal("0.00"), payment - interest_paid)

    if principal_paid > rem:
        principal_paid = rem
        payment = principal_paid + interest_paid

    loan.remaining_balance = (rem - principal_paid).quantize(Decimal("0.01"))

    db.execute(
        text(
            "INSERT INTO transactions (user_id, amount, title, category, type, date) "
            "VALUES (:u, :a, :t, 'Debt', CAST('EXPENSE' AS transactiontype), :d)"
        ),
        {
            "u": current_user.id,
            "a": float(payment),
            "t": f"{loan.name} EMI (Principal: {principal_paid}, Interest: {interest_paid})",
            "d": datetime.datetime.utcnow(),
        },
    )
    db.commit()

    return {
        "loan_id": loan.id,
        "payment_total": float(payment),
        "principal_reduction": float(principal_paid),
        "interest_paid": float(interest_paid),
        "new_remaining_balance": float(loan.remaining_balance),
    }


@router.get("/net-worth-timeline")
def get_net_worth_timeline(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    overview = get_wealth_overview(db=db, current_user=current_user)
    current_net_worth = Decimal(str(overview["summary"]["net_worth"]))

    rows = db.execute(
        text("""
            SELECT
                TO_CHAR(date, 'YYYY-MM') AS ym,
                COALESCE(SUM(CASE WHEN type = CAST('INCOME' AS transactiontype) THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = CAST('EXPENSE' AS transactiontype) THEN amount ELSE 0 END), 0) AS expense
            FROM transactions
            WHERE user_id = :uid
            GROUP BY ym
            ORDER BY ym DESC
            LIMIT 12
        """),
        {"uid": current_user.id},
    ).fetchall()

    timeline = []
    running_nw = current_net_worth
    for row in rows:
        net_flow = Decimal(str(row.income)) - Decimal(str(row.expense))
        timeline.append({
            "month": row.ym,
            "net_worth": round(float(running_nw), 2),
            "monthly_savings": round(float(net_flow), 2),
        })
        running_nw -= net_flow

    timeline.reverse()
    return {"timeline": timeline}


@router.get("/subscriptions")
def get_subscription_radar(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    rows = db.execute(
        text("""
            SELECT
                LOWER(TRIM(title)) AS norm_title,
                MAX(title) AS display_title,
                MAX(category) AS category,
                COUNT(DISTINCT TO_CHAR(date, 'YYYY-MM')) AS active_months,
                ROUND(AVG(amount)::numeric, 2) AS avg_amount,
                MAX(date) AS last_charged
            FROM transactions
            WHERE user_id = :uid
              AND type = CAST('EXPENSE' AS transactiontype)
              AND category NOT IN ('Salary', 'Tax', 'Housing', 'Debt')
            GROUP BY LOWER(TRIM(title))
            HAVING COUNT(DISTINCT TO_CHAR(date, 'YYYY-MM')) >= 2
               OR MAX(category) = 'Subscriptions'
            ORDER BY avg_amount DESC
        """),
        {"uid": current_user.id},
    ).fetchall()

    items = []
    monthly_burn = Decimal("0.00")
    for r in rows:
        amt = Decimal(str(r.avg_amount))
        monthly_burn += amt
        items.append({
            "name": r.display_title,
            "category": r.category,
            "monthly_cost": float(amt),
            "annualized_cost": round(float(amt * Decimal("12")), 2),
            "months_detected": r.active_months,
            "last_charged": r.last_charged.isoformat() if r.last_charged else None,
        })

    return {
        "monthly_passive_burn": round(float(monthly_burn), 2),
        "annual_passive_burn": round(float(monthly_burn * Decimal("12")), 2),
        "subscriptions": items,
    }
