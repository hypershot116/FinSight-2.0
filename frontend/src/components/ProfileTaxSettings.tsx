import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import {
  UserCog,
  Calculator,
  CheckCircle2,
  Plus,
  Trash2,
  RotateCcw,
  Globe,
} from 'lucide-react';

interface TaxSlab {
  label: string;
  width: number | null;
  rate: number;
}

interface BreakdownRow extends TaxSlab {
  taxable_amount: number;
  tax_amount: number;
}

interface CountryPreset {
  name: string;
  currency: string;
  slabs: TaxSlab[];
}

const DEFAULT_PRESETS: Record<string, CountryPreset> = {
  BD: {
    name: 'Bangladesh (FY 2026–27)',
    currency: 'BDT',
    slabs: [
      { label: 'Tax-Free Threshold', width: 400000, rate: 0 },
      { label: 'Slab 2', width: 300000, rate: 10 },
      { label: 'Slab 3', width: 400000, rate: 15 },
      { label: 'Slab 4', width: 500000, rate: 20 },
      { label: 'Slab 5', width: 2000000, rate: 25 },
      { label: 'Top Bracket', width: null, rate: 30 },
    ],
  },
  US: {
    name: 'United States (2026 Federal Single)',
    currency: 'USD',
    slabs: [
      { label: 'Standard Deduction', width: 16100, rate: 0 },
      { label: '10% Bracket', width: 12400, rate: 10 },
      { label: '12% Bracket', width: 38000, rate: 12 },
      { label: '22% Bracket', width: 55300, rate: 22 },
      { label: '24% Bracket', width: 96075, rate: 24 },
      { label: '32% Bracket', width: 54450, rate: 32 },
      { label: '35% Bracket', width: 384375, rate: 35 },
      { label: '37% Top Bracket', width: null, rate: 37 },
    ],
  },
  UK: {
    name: 'United Kingdom (2026–27 HMRC)',
    currency: 'GBP',
    slabs: [
      { label: 'Personal Allowance', width: 12570, rate: 0 },
      { label: 'Basic Rate', width: 37700, rate: 20 },
      { label: 'Higher Rate', width: 74870, rate: 40 },
      { label: 'Additional Rate', width: null, rate: 45 },
    ],
  },
  DE: {
    name: 'Germany (2026 Progressive)',
    currency: 'EUR',
    slabs: [
      { label: 'Grundfreibetrag (Tax-Free)', width: 12348, rate: 0 },
      { label: 'Entry Progressive Zone', width: 5451, rate: 14 },
      { label: 'Upper Progressive Zone', width: 51999, rate: 24 },
      { label: '42% Bracket', width: 208027, rate: 42 },
      { label: '45% Top Bracket', width: null, rate: 45 },
    ],
  },
};

export const ProfileTaxSettings: React.FC<{ onCurrencyChange?: (c: string) => void }> = ({
  onCurrencyChange,
}) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('BDT');
  const [theme, setTheme] = useState('system');
  const [notifications, setNotifications] = useState(true);

  const [countryCode, setCountryCode] = useState('BD');
  const [presets, setPresets] = useState<Record<string, CountryPreset>>(DEFAULT_PRESETS);
  const [slabs, setSlabs] = useState<TaxSlab[]>(DEFAULT_PRESETS.BD.slabs);
  const [annualGross, setAnnualGross] = useState('720000');
  const [taxSummary, setTaxSummary] = useState({
    estimated_annual_tax: 0,
    effective_tax_rate_pct: 0,
    total_tax_withheld: 0,
  });
  const [breakdown, setBreakdown] = useState<BreakdownRow[]>([]);

  const [salaryInput, setSalaryInput] = useState('60000');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savingTax, setSavingTax] = useState(false);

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
    if (t.presets) {
      setPresets(t.presets);
    }
    setCountryCode(t.country_code || 'BD');
    setAnnualGross(String(t.estimated_annual_gross || 0));
    if (Array.isArray(t.slabs) && t.slabs.length > 0) {
      setSlabs(t.slabs);
    }
    setBreakdown(Array.isArray(t.breakdown) ? t.breakdown : []);
    setTaxSummary({
      estimated_annual_tax: t.estimated_annual_tax,
      effective_tax_rate_pct: t.effective_tax_rate_pct,
      total_tax_withheld: t.total_tax_withheld,
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCountryPresetChange = (nextCode: string) => {
    setCountryCode(nextCode);
    const preset = presets[nextCode];
    if (preset) {
      setSlabs(preset.slabs.map((s) => ({ ...s })));
      setStatusMsg(`Loaded ${preset.name} preset. Edit any bracket below or click Save Tax Rules.`);
    }
  };

  const handleSlabChange = (index: number, field: keyof TaxSlab, rawVal: string) => {
    setSlabs((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        if (field === 'label') return { ...s, label: rawVal };
        if (field === 'rate') {
          const parsed = parseFloat(rawVal);
          return { ...s, rate: isNaN(parsed) ? 0 : Math.min(100, Math.max(0, parsed)) };
        }
        if (field === 'width') {
          if (i === prev.length - 1) return { ...s, width: null };
          const parsed = parseFloat(rawVal);
          return { ...s, width: isNaN(parsed) || parsed <= 0 ? 1 : parsed };
        }
        return s;
      })
    );
    if (countryCode !== 'CUSTOM') {
      setCountryCode('CUSTOM');
    }
  };

  const addSlab = () => {
    setSlabs((prev) => {
      const copy = prev.map((s, idx) =>
        idx === prev.length - 1 && s.width === null ? { ...s, width: 50000 } : { ...s }
      );
      copy.push({ label: `Bracket ${copy.length + 1}`, width: null, rate: 25 });
      return copy;
    });
    setCountryCode('CUSTOM');
  };

  const removeSlab = (index: number) => {
    if (slabs.length <= 1) return;
    setSlabs((prev) => {
      const next = prev.filter((_, i) => i !== index).map((s) => ({ ...s }));
      next[next.length - 1].width = null;
      return next;
    });
    setCountryCode('CUSTOM');
  };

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
    setSavingTax(true);
    try {
      await api.put('/api/tax/profile', {
        tax_year: 2026,
        country_code: countryCode,
        estimated_annual_gross: parseFloat(annualGross) || 0,
        slabs,
      });
      await loadData();
      setStatusMsg('Tax rules and progressive brackets saved.');
    } finally {
      setSavingTax(false);
    }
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

  const activePresetCurrency = presets[countryCode]?.currency || currency;

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="glass-card p-3.5 rounded-2xl border-emerald-400/50 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[11px] font-bold text-slate-600 hover:text-slate-950 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 5 Cols: Identity & Preferences */}
        <form
          onSubmit={saveProfile}
          className="xl:col-span-5 glass-card p-6 rounded-2xl space-y-4 min-w-0 self-start"
        >
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <UserCog className="w-5 h-5 text-teal-700" />
            <span>Identity &amp; App Preferences</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              className="w-full px-3.5 py-2 rounded-xl text-xs font-medium outline-none"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number</label>
            <input
              className="w-full px-3.5 py-2 rounded-xl text-xs font-medium outline-none"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Base Currency</label>
              <select
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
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
              <label className="block text-xs font-semibold text-slate-600 mb-1">Theme Mode</label>
              <select
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
              >
                <option value="system">Liquid Glass (Auto)</option>
                <option value="light">Light Frost</option>
                <option value="dark">Deep Slate</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={notifications}
              onChange={(e) => setNotifications(e.target.checked)}
            />
            Enable weekly financial summary &amp; credit limit alerts
          </label>

          <button
            type="submit"
            className="w-full py-2.5 rounded-full bg-[#1e242b] !text-white text-xs font-bold hover:bg-slate-800 shadow-md transition-colors cursor-pointer"
          >
            Save Preferences
          </button>
        </form>

        {/* Right 7 Cols: Editable Multi-Country Progressive Tax Engine */}
        <div className="xl:col-span-7 glass-card p-6 rounded-2xl space-y-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Calculator className="w-5 h-5 text-teal-700" />
                <span>Editable Multi-Country Tax Engine</span>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Load a country preset or customize any tax-free threshold, bracket width, and rate.
              </p>
            </div>

            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-teal-600/12 text-teal-800 border border-teal-600/20">
              {countryCode === 'CUSTOM'
                ? 'Custom Rules'
                : presets[countryCode]?.name || countryCode}
            </span>
          </div>

          {/* 3 KPI Summary Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            <div className="p-3.5 rounded-2xl bg-white/55 border border-white/80">
              <div className="text-[11px] font-semibold text-slate-500">Est. Annual Tax</div>
              <div className="text-base font-extrabold text-amber-700 tabular-nums mt-1">
                {currency} {taxSummary.estimated_annual_tax.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/55 border border-white/80">
              <div className="text-[11px] font-semibold text-slate-500">Effective Tax Rate</div>
              <div className="text-base font-extrabold text-teal-800 tabular-nums mt-1">
                {taxSummary.effective_tax_rate_pct}%
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/55 border border-white/80">
              <div className="text-[11px] font-semibold text-slate-500">YTD Tax Withheld</div>
              <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-1">
                {currency} {taxSummary.total_tax_withheld.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Country Preset Loader + Annual Gross Form */}
          <form onSubmit={saveTaxProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                  <Globe className="w-3.5 h-3.5 text-teal-700" />
                  <span>Country Preset Template</span>
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={countryCode}
                    onChange={(e) => handleCountryPresetChange(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold outline-none"
                  >
                    <option value="BD">Bangladesh (FY 2026–27)</option>
                    <option value="US">United States (2026 Federal)</option>
                    <option value="UK">United Kingdom (2026–27 HMRC)</option>
                    <option value="DE">Germany (2026 Progressive)</option>
                    <option value="CUSTOM">Custom (User Edited)</option>
                  </select>
                  {countryCode !== 'CUSTOM' && presets[countryCode] && (
                    <button
                      type="button"
                      title="Reset to default preset slabs"
                      onClick={() => handleCountryPresetChange(countryCode)}
                      className="ios-liquid-glass-bar px-2.5 py-2 rounded-xl text-slate-700 hover:text-slate-950 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Estimated Annual Gross ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-bold tabular-nums outline-none"
                  placeholder="Estimated Annual Gross Income"
                  value={annualGross}
                  onChange={(e) => setAnnualGross(e.target.value)}
                />
              </div>
            </div>

            {activePresetCurrency !== currency && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/25 text-[11px] font-semibold text-amber-900">
                <span>
                  Preset thresholds are denominated in {activePresetCurrency}, while your display currency is {currency}.
                </span>
                <button
                  type="button"
                  onClick={() => setCurrency(activePresetCurrency)}
                  className="underline font-bold shrink-0 cursor-pointer"
                >
                  Switch to {activePresetCurrency}
                </button>
              </div>
            )}

            {/* Editable Progressive Tax Brackets Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-900">
                  Editable Tax Brackets (Marginal Slabs)
                </span>
                <button
                  type="button"
                  onClick={addSlab}
                  disabled={slabs.length >= 15}
                  className="ios-liquid-glass-bar inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold text-slate-900 hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-teal-700" /> Add Bracket
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
                {slabs.map((slab, idx) => {
                  const isLast = idx === slabs.length - 1;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-white/55 border border-white/80"
                    >
                      <input
                        type="text"
                        value={slab.label}
                        onChange={(e) => handleSlabChange(idx, 'label', e.target.value)}
                        placeholder={`Bracket ${idx + 1}`}
                        className="col-span-5 px-2.5 py-1.5 rounded-lg text-xs font-semibold outline-none"
                      />

                      <div className="col-span-4">
                        {isLast ? (
                          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/5 text-[11px] font-bold text-slate-600 text-center">
                            Remaining Income
                          </div>
                        ) : (
                          <input
                            type="number"
                            step="1"
                            min="1"
                            value={slab.width ?? ''}
                            onChange={(e) => handleSlabChange(idx, 'width', e.target.value)}
                            placeholder="Slice Width"
                            title="Income width inside this bracket"
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                          />
                        )}
                      </div>

                      <div className="col-span-2 relative">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={slab.rate}
                          onChange={(e) => handleSlabChange(idx, 'rate', e.target.value)}
                          className="w-full pl-2 pr-5 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                        />
                        <span className="pointer-events-none absolute right-2 top-1.5 text-[11px] font-bold text-slate-500">
                          %
                        </span>
                      </div>

                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeSlab(idx)}
                          disabled={slabs.length <= 1}
                          title="Remove bracket"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingTax}
              className="w-full py-2.5 rounded-full bg-[#1e242b] !text-white text-xs font-bold hover:bg-slate-800 shadow-md transition-colors cursor-pointer"
            >
              {savingTax ? 'Saving Brackets...' : 'Save Tax Rules & Recalculate'}
            </button>
          </form>

          {/* Live Slab-by-Slab Breakdown Preview */}
          {breakdown.length > 0 && Number(annualGross) > 0 && (
            <div className="pt-3 border-t border-slate-900/10 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Active Slab Calculation Breakdown
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {breakdown.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/45 border border-white/75 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-slate-800 truncate">
                        {row.label} ({row.rate}%)
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Taxed slice: {currency} {row.taxable_amount.toLocaleString()}
                      </p>
                    </div>
                    <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                      {currency} {row.tax_amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Log Monthly Gross Salary */}
          <form onSubmit={logSalary} className="pt-4 border-t border-slate-900/10 space-y-2">
            <div className="text-xs font-bold text-slate-800">
              Log Monthly Gross Salary (Auto-deducts {taxSummary.effective_tax_rate_pct}% effective tax into ledger)
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                required
                className="flex-1 px-3.5 py-2 rounded-xl text-xs font-bold tabular-nums outline-none"
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-teal-700 hover:bg-teal-800 !text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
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
