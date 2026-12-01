import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { UserCog, Calculator, CheckCircle2 } from 'lucide-react';

export const ProfileTaxSettings: React.FC<{ onCurrencyChange?: (c: string) => void }> = ({
  onCurrencyChange,
}) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('BDT');
  const [theme, setTheme] = useState('system');
  const [notifications, setNotifications] = useState(true);

  const [annualGross, setAnnualGross] = useState('720000');
  const [taxSummary, setTaxSummary] = useState({
    estimated_annual_tax: 0,
    effective_tax_rate_pct: 0,
    total_tax_withheld: 0,
  });

  const [salaryInput, setSalaryInput] = useState('60000');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = async () => {
    const [pRes, tRes] = await Promise.all([
      api.get('/api/profile/settings'),
      api.get('/api/tax/profile'),
    ]);
    const p = pRes.data;
    setName(p.name || '');
    setPhone(p.phone_number || '');
    setCurrency(p.base_currency || 'BDT');
    setTheme(p.theme || 'system');
    setNotifications(Boolean(p.email_notifications));
    onCurrencyChange?.(p.base_currency || 'BDT');

    const t = tRes.data;
    setAnnualGross(String(t.estimated_annual_gross || 0));
    setTaxSummary({
      estimated_annual_tax: t.estimated_annual_tax,
      effective_tax_rate_pct: t.effective_tax_rate_pct,
      total_tax_withheld: t.total_tax_withheld,
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put('/api/profile/settings', {
      name,
      phone_number: phone,
      base_currency: currency,
      theme,
      email_notifications: notifications,
    });
    await api.put('/me/currency', { currency }).catch(() => {});
    queryClient.invalidateQueries({ queryKey: ['me'] });
    onCurrencyChange?.(currency);
    setStatusMsg('Profile and currency preferences saved.');
  };

  const saveTaxProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put('/api/tax/profile', {
      tax_year: 2026,
      estimated_annual_gross: parseFloat(annualGross) || 0,
    });
    await loadData();
    setStatusMsg('Tax bracket profile updated.');
  };

  const logSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/api/tax/log-salary', {
      gross_amount: parseFloat(salaryInput),
      title: 'Monthly Gross Salary',
    });
    const d = res.data;
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    await loadData();
    setStatusMsg(
      `Logged Gross ${currency} ${d.gross_salary.toLocaleString()} → Withheld ${currency} ${d.tax_withheld.toLocaleString()} (${d.effective_tax_rate_pct}%) → Net Take-Home ${currency} ${d.net_take_home.toLocaleString()}.`
    );
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center">
          <CheckCircle2 className="w-4 h-4 mr-2 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Identity & Preferences */}
        <form onSubmit={saveProfile} className="bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
          <h3 className="text-lg font-bold text-textMain flex items-center">
            <UserCog className="w-5 h-5 mr-2 text-primary" /> Identity & App Preferences
          </h3>
          <div>
            <label className="block text-xs font-medium text-textMuted mb-1">Full Name</label>
            <input
              className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-textMuted mb-1">Phone Number</label>
            <input
              className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-textMuted mb-1">Base Currency</label>
              <select
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="BDT">BDT (৳)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-textMuted mb-1">Theme</label>
              <select
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-textMain pt-1">
            <input
              type="checkbox"
              checked={notifications}
              onChange={(e) => setNotifications(e.target.checked)}
            />
            Enable weekly financial summary & credit limit alerts
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-95"
          >
            Save Preferences
          </button>
        </form>

        {/* Automated Income Tax & Payroll Withholding */}
        <div className="bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
          <h3 className="text-lg font-bold text-textMain flex items-center">
            <Calculator className="w-5 h-5 mr-2 text-primary" /> Automated Income Tax Engine
          </h3>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-white border border-gray-100">
              <div className="text-[11px] text-textMuted">Est. Annual Tax</div>
              <div className="text-sm font-bold text-amber-600 mt-1">
                {currency} {taxSummary.estimated_annual_tax.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-white border border-gray-100">
              <div className="text-[11px] text-textMuted">Effective Rate</div>
              <div className="text-sm font-bold text-primary mt-1">{taxSummary.effective_tax_rate_pct}%</div>
            </div>
            <div className="p-3 rounded-xl bg-white border border-gray-100">
              <div className="text-[11px] text-textMuted">YTD Withheld</div>
              <div className="text-sm font-bold text-success mt-1">
                {currency} {taxSummary.total_tax_withheld.toLocaleString()}
              </div>
            </div>
          </div>

          <form onSubmit={saveTaxProfile} className="flex gap-2">
            <input
              type="number"
              className="flex-1 px-3 py-2 border rounded-lg text-sm bg-white outline-none"
              placeholder="Estimated Annual Gross Income"
              value={annualGross}
              onChange={(e) => setAnnualGross(e.target.value)}
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-gray-800"
            >
              Update Bracket
            </button>
          </form>

          <form onSubmit={logSalary} className="pt-3 border-t border-gray-100 space-y-2">
            <div className="text-xs font-medium text-textMain">
              Log Monthly Gross Salary (Auto-deducts effective tax into ledger)
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                className="flex-1 px-3 py-2 border rounded-lg text-sm bg-white outline-none"
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
              >
                Log Gross Pay
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
