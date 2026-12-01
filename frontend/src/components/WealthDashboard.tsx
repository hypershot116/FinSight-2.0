import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { Landmark, CreditCard, TrendingUp, AlertTriangle, Plus, Repeat, CheckCircle2, Trash2 } from 'lucide-react';

interface AccountItem {
  id: number;
  institution: string;
  account_type: string;
  balance: number;
  credit_limit: number | null;
  utilization_pct: number | null;
  utilization_warning: boolean;
  interest_rate: number | null;
  maturity_date: string | null;
  projected_maturity_value: number | null;
}

interface LoanItem {
  id: number;
  loan_type: string;
  name: string;
  principal: number;
  remaining_balance: number;
  apr: number;
  term_months: number;
  monthly_emi: number;
  paid_off_pct: number;
}

interface TimelinePoint {
  month: string;
  net_worth: number;
  monthly_savings: number;
}

interface SubscriptionItem {
  name: string;
  category: string;
  monthly_cost: number;
  annualized_cost: number;
  months_detected: number;
}

export const WealthDashboard: React.FC<{ currency?: string }> = ({ currency = 'BDT' }) => {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState({
    total_assets: 0,
    credit_card_debt: 0,
    loan_debt: 0,
    total_liabilities: 0,
    net_worth: 0,
  });
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [loans, setLoans] = useState<LoanItem[]>([]);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [subs, setSubs] = useState<{
    monthly_passive_burn: number;
    annual_passive_burn: number;
    subscriptions: SubscriptionItem[];
  }>({ monthly_passive_burn: 0, annual_passive_burn: 0, subscriptions: [] });

  const [loading, setLoading] = useState(true);
  const [emiReceipt, setEmiReceipt] = useState<string | null>(null);

  // Account Form
  const [inst, setInst] = useState('');
  const [accType, setAccType] = useState('SAVINGS');
  const [balance, setBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [interestRate, setInterestRate] = useState('');

  // Loan Form
  const [loanName, setLoanName] = useState('');
  const [loanType, setLoanType] = useState('AUTO');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanApr, setLoanApr] = useState('');
  const [loanTerm, setLoanTerm] = useState('36');
  const [loanEmi, setLoanEmi] = useState('');

  const fmt = (amt: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amt);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ovRes, tlRes, subRes] = await Promise.all([
        api.get('/api/wealth/overview'),
        api.get('/api/wealth/net-worth-timeline'),
        api.get('/api/wealth/subscriptions'),
      ]);
      setSummary(ovRes.data.summary);
      setAccounts(ovRes.data.accounts || []);
      setLoans(ovRes.data.loans || []);
      setTimeline(tlRes.data.timeline || []);
      setSubs(subRes.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inst || !balance) return;
    await api.post('/api/wealth/accounts', {
      institution: inst,
      account_type: accType,
      balance: parseFloat(balance),
      credit_limit: accType === 'CREDIT' && creditLimit ? parseFloat(creditLimit) : null,
      interest_rate: accType === 'FDR' && interestRate ? parseFloat(interestRate) : null,
    });
    setInst('');
    setBalance('');
    setCreditLimit('');
    setInterestRate('');
    loadAll();
  };

  const handleDeleteAccount = async (id: number) => {
    await api.delete(`/api/wealth/accounts/${id}`);
    loadAll();
  };

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanName || !loanPrincipal || !loanEmi) return;
    const principalVal = parseFloat(loanPrincipal);
    await api.post('/api/wealth/loans', {
      loan_type: loanType,
      name: loanName,
      principal: principalVal,
      remaining_balance: principalVal,
      apr: parseFloat(loanApr) || 0,
      term_months: parseInt(loanTerm, 10) || 12,
      monthly_emi: parseFloat(loanEmi),
    });
    setLoanName('');
    setLoanPrincipal('');
    setLoanApr('');
    setLoanEmi('');
    loadAll();
  };

  const handlePayEmi = async (loanId: number) => {
    const res = await api.post(`/api/wealth/loans/${loanId}/pay`, {});
    const d = res.data;
    setEmiReceipt(
      `EMI Logged (${fmt(d.payment_total)}): Principal reduced by ${fmt(d.principal_reduction)}, Interest paid ${fmt(d.interest_paid)}.`
    );
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    loadAll();
  };

  const maxNw = Math.max(1, ...timeline.map((t) => Math.abs(t.net_worth)));

  if (loading) {
    return <div className="py-12 text-center text-sm text-textMuted">Loading wealth & amortization data...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Net Worth Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
          <div className="flex items-center text-sm font-medium text-textMuted mb-2">
            <TrendingUp className="w-4 h-4 mr-2 text-primary" /> Net Worth
          </div>
          <div className={`text-xl sm:text-2xl 2xl:text-3xl tabular-nums truncate font-bold ${summary.net_worth >= 0 ? 'text-success' : 'text-danger'}`}>
            {fmt(summary.net_worth)}
          </div>
          <p className="text-xs text-textMuted mt-1">Assets minus Credit & Loans</p>
        </div>

        <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
          <div className="flex items-center text-sm font-medium text-textMuted mb-2">
            <Landmark className="w-4 h-4 mr-2 text-primary" /> Liquid Assets & FDR
          </div>
          <div className="text-xl sm:text-2xl 2xl:text-3xl tabular-nums truncate font-bold text-textMain">{fmt(summary.total_assets)}</div>
          <p className="text-xs text-textMuted mt-1">
            {accounts.filter((a) => a.account_type !== 'CREDIT').length} active deposit accounts
          </p>
        </div>

        <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
          <div className="flex items-center text-sm font-medium text-textMuted mb-2">
            <CreditCard className="w-4 h-4 mr-2 text-amber-500" /> Total Liabilities
          </div>
          <div className="text-xl sm:text-2xl 2xl:text-3xl tabular-nums truncate font-bold text-danger">{fmt(summary.total_liabilities)}</div>
          <p className="text-xs text-textMuted mt-1">
            Cards: {fmt(summary.credit_card_debt)} • Loans: {fmt(summary.loan_debt)}
          </p>
        </div>

        <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
          <div className="flex items-center text-sm font-medium text-textMuted mb-2">
            <Repeat className="w-4 h-4 mr-2 text-purple-600" /> Passive Burn Rate
          </div>
          <div className="text-xl sm:text-2xl 2xl:text-3xl tabular-nums truncate font-bold text-textMain">{fmt(subs.monthly_passive_burn)}/mo</div>
          <p className="text-xs text-textMuted mt-1">{fmt(subs.annual_passive_burn)} annualized</p>
        </div>
      </div>

      {/* 12-Month Net Worth Timeline */}
      {timeline.length > 0 && (
        <div className="bg-surface p-6 rounded-2xl shadow-card min-w-0">
          <h3 className="text-lg font-bold text-textMain mb-4">Net Worth Accumulation Timeline (12 Months)</h3>
          <div className="grid grid-cols-6 sm:grid-cols-12 gap-3 items-end h-40 pt-6">
            {timeline.map((pt) => {
              const heightPct = Math.max(14, Math.round((Math.abs(pt.net_worth) / maxNw) * 100));
              return (
                <div key={pt.month} className="flex flex-col items-center h-full justify-end group">
                  <span className="text-[10px] font-medium text-textMuted opacity-0 group-hover:opacity-100 mb-1">
                    {Math.round(pt.net_worth / 1000)}k
                  </span>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-t-lg transition-all ${
                      pt.net_worth >= 0 ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-red-400'
                    }`}
                    title={`${pt.month}: ${fmt(pt.net_worth)} (Net flow: ${fmt(pt.monthly_savings)})`}
                  />
                  <span className="text-xs text-textMuted mt-1.5">{pt.month.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Banking, FDR & Credit Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
          <h3 className="text-lg font-bold text-textMain">Bank Accounts, FDRs & Credit Cards</h3>
          <div className="space-y-3">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="p-4 rounded-xl border border-gray-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-textMain">{acc.institution}</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                      {acc.account_type}
                    </span>
                    {acc.utilization_warning && (
                      <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-md bg-red-50 text-red-600 border border-red-200">
                        <AlertTriangle className="w-3 h-3 mr-1" /> High Utilization ({acc.utilization_pct}%)
                      </span>
                    )}
                  </div>

                  {acc.account_type === 'CREDIT' && acc.credit_limit && (
                    <div className="mt-2 w-60">
                      <div className="flex justify-between text-xs text-textMuted mb-1">
                        <span>Utilization: {acc.utilization_pct}%</span>
                        <span>Limit: {fmt(acc.credit_limit)}</span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${acc.utilization_warning ? 'bg-red-500' : 'bg-primary'}`}
                          style={{ width: `${Math.min(100, acc.utilization_pct || 0)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {acc.account_type === 'FDR' && acc.interest_rate && (
                    <p className="text-xs text-emerald-600 font-medium mt-1">
                      APY: {acc.interest_rate}% • 1-Yr Maturity Projection: {fmt(acc.projected_maturity_value || acc.balance)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className={`font-bold text-base ${acc.account_type === 'CREDIT' ? 'text-danger' : 'text-textMain'}`}>
                    {acc.account_type === 'CREDIT' ? `-${fmt(acc.balance)}` : fmt(acc.balance)}
                  </span>
                  <button
                    onClick={() => handleDeleteAccount(acc.id)}
                    className="text-gray-400 hover:text-red-500"
                    title="Remove account"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Add Account Form */}
        <form onSubmit={handleAddAccount} className="bg-surface p-6 rounded-2xl shadow-card space-y-3 min-w-0">
          <h3 className="text-lg font-bold text-textMain">Add Account / FDR / Card</h3>
          <input
            className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
            placeholder="Institution (e.g., EBL, City Bank)"
            value={inst}
            onChange={(e) => setInst(e.target.value)}
            required
          />
          <select
            className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
            value={accType}
            onChange={(e) => setAccType(e.target.value)}
          >
            <option value="SAVINGS">Savings Account</option>
            <option value="CHECKING">Checking Account</option>
            <option value="FDR">Fixed Deposit (FDR)</option>
            <option value="CREDIT">Credit Card</option>
          </select>
          <input
            type="number"
            step="0.01"
            className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
            placeholder={accType === 'CREDIT' ? 'Current Statement Balance' : 'Current Balance'}
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            required
          />
          {accType === 'CREDIT' && (
            <input
              type="number"
              step="0.01"
              className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
              placeholder="Credit Limit"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
            />
          )}
          {accType === 'FDR' && (
            <input
              type="number"
              step="0.01"
              className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
              placeholder="Annual Interest Rate (%)"
              value={interestRate}
              onChange={(e) => setInterestRate(e.target.value)}
            />
          )}
          <button
            type="submit"
            className="w-full flex items-center justify-center py-2.5 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-95"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Account
          </button>
        </form>
      </div>

      {/* Loans Amortization & Subscription Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
          <h3 className="text-lg font-bold text-textMain">Debt & Loan Amortization</h3>
          {emiReceipt && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center">
              <CheckCircle2 className="w-4 h-4 mr-2 shrink-0 text-emerald-600" />
              <span>{emiReceipt}</span>
            </div>
          )}

          <div className="space-y-3">
            {loans.map((ln) => (
              <div key={ln.id} className="p-4 rounded-xl border border-gray-100 bg-white space-y-2.5">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-semibold text-textMain">{ln.name}</div>
                    <div className="text-xs text-textMuted">
                      {ln.loan_type} • APR {ln.apr}% • EMI {fmt(ln.monthly_emi)}
                    </div>
                  </div>
                  <button
                    onClick={() => handlePayEmi(ln.id)}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-medium hover:opacity-95"
                  >
                    Log EMI Payment
                  </button>
                </div>
                <div className="flex justify-between text-xs text-textMuted">
                  <span>Remaining: {fmt(ln.remaining_balance)}</span>
                  <span className="font-medium text-emerald-600">{ln.paid_off_pct}% Paid Off</span>
                </div>
                <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${ln.paid_off_pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddLoan} className="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2">
            <input
              placeholder="Loan Name (e.g., Home Mortgage)"
              value={loanName}
              onChange={(e) => setLoanName(e.target.value)}
              className="col-span-2 px-3 py-2 border rounded-lg text-xs bg-white outline-none"
              required
            />
            <select
              value={loanType}
              onChange={(e) => setLoanType(e.target.value)}
              className="px-3 py-2 border rounded-lg text-xs bg-white outline-none"
            >
              <option value="AUTO">Auto Loan</option>
              <option value="MORTGAGE">Mortgage</option>
              <option value="PERSONAL">Personal Loan</option>
            </select>
            <input
              type="number"
              step="0.01"
              placeholder="Principal"
              value={loanPrincipal}
              onChange={(e) => setLoanPrincipal(e.target.value)}
              className="px-3 py-2 border rounded-lg text-xs bg-white outline-none"
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="APR %"
              value={loanApr}
              onChange={(e) => setLoanApr(e.target.value)}
              className="px-3 py-2 border rounded-lg text-xs bg-white outline-none"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Monthly EMI"
              value={loanEmi}
              onChange={(e) => setLoanEmi(e.target.value)}
              className="px-3 py-2 border rounded-lg text-xs bg-white outline-none"
              required
            />
            <button
              type="submit"
              className="col-span-2 py-2 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-gray-800"
            >
              + Track New Loan
            </button>
          </form>
        </div>

        {/* Subscription Radar */}
        <div className="bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-bold text-textMain">Subscription Radar</h3>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-purple-50 text-purple-700">
              {subs.subscriptions.length} recurring items
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-textMuted border-b border-gray-100">
                <tr>
                  <th className="py-2">Merchant</th>
                  <th className="py-2">Frequency</th>
                  <th className="py-2 text-right">Monthly</th>
                  <th className="py-2 text-right">Yearly</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {subs.subscriptions.map((s) => (
                  <tr key={s.name}>
                    <td className="py-2.5 font-medium text-textMain">{s.name}</td>
                    <td className="py-2.5 text-xs text-textMuted">{s.months_detected} mo detected</td>
                    <td className="py-2.5 text-right text-textMain">{fmt(s.monthly_cost)}</td>
                    <td className="py-2.5 text-right font-semibold text-amber-600">{fmt(s.annualized_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
