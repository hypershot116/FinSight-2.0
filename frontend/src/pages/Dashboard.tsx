import React, { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { AreaChart, Area, XAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { Wallet, TrendingUp, TrendingDown, PieChart as PieIcon, Sparkles, LogOut, Plus, ShieldAlert, Trash2, Pencil, Check, Key, Download, Upload, Target, Search, Landmark, Bot, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WealthDashboard } from '../components/WealthDashboard';
import { HybridRagChat } from '../components/HybridRagChat';
import { ProfileTaxSettings } from '../components/ProfileTaxSettings';

interface Transaction { id: number; amount: number; title: string; category: string; type: string; date: string; }
interface Budget { id: number; category: string; monthly_limit: number; }
type CashFlowRange = '7D' | '1M' | '3M' | '1Y' | '5Y' | '10Y';

const RANGE_OPTIONS: { id: CashFlowRange; label: string; title: string }[] = [
  { id: '7D', label: '1/4 Mo', title: '7 Days (1/4 Month)' },
  { id: '1M', label: '1M', title: '1 Month' },
  { id: '3M', label: '1Q', title: '3 Months (1 Quarter)' },
  { id: '1Y', label: '1Y', title: '1 Year' },
  { id: '5Y', label: '5Y', title: '5 Years' },
  { id: '10Y', label: '10Y', title: '10 Years' },
];

const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Housing', 'Subscriptions', 'Debt', 'Tax', 'General'];
const INCOME_CATEGORIES = ['Salary', 'Investment', 'Other'];
const CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP'];

export default function Dashboard() {
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Navigation & UI State
  const [activeTab, setActiveTab] = useState<'overview' | 'wealth' | 'rag' | 'settings'>('overview');
  const [cashFlowRange, setCashFlowRange] = useState<CashFlowRange>('1M');
  const [form, setForm] = useState({ title: '', amount: '', category: 'Food', type: 'EXPENSE', date: new Date().toISOString().split('T')[0] });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filter, setFilter] = useState({ type: 'ALL', search: '', month: new Date().toISOString().slice(0, 7) });
  const [budgetForm, setBudgetForm] = useState({ category: 'Food', limit: '' });

  // AI & BYOK State
  const [aiInsight, setAiInsight] = useState<string>('');
  const [aiProviderUsed, setAiProviderUsed] = useState<string>('');
  const [loadingAi, setLoadingAi] = useState<boolean>(false);
  const [showKeySettings, setShowKeySettings] = useState<boolean>(false);
  const [savedAiKey, setSavedAiKey] = useState<string>(() => localStorage.getItem('finsight_ai_key') || '');
  const [savedAiProvider, setSavedAiProvider] = useState<'groq' | 'gemini'>(() => (localStorage.getItem('finsight_ai_provider') as 'groq' | 'gemini') || 'groq');
  const [keyInput, setKeyInput] = useState<string>(savedAiKey);
  const [providerInput, setProviderInput] = useState<'groq' | 'gemini'>(savedAiProvider);

  // Data Fetching
  const { data: userProfile } = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/me')).data });
  const { data: transactions = [], isLoading } = useQuery<Transaction[]>({ queryKey: ['transactions'], queryFn: async () => (await api.get('/transactions')).data });
  const { data: budgets = [] } = useQuery<Budget[]>({ queryKey: ['budgets'], queryFn: async () => (await api.get('/budgets')).data });

  // Mutations
  const resetForm = () => { setForm({ title: '', amount: '', category: 'Food', type: 'EXPENSE', date: new Date().toISOString().split('T')[0] }); setEditingId(null); };

  const mutTx = useMutation({
    mutationFn: async (data: any) => editingId ? api.put(`/transactions/${editingId}`, data) : api.post('/transactions', data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['transactions'] }); resetForm(); },
  });
  const delTx = useMutation({ mutationFn: async (id: number) => api.delete(`/transactions/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['transactions'] }) });

  const mutCurrency = useMutation({ mutationFn: async (c: string) => api.put('/me/currency', { currency: c }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }) });
  const mutBudget = useMutation({ mutationFn: async (data: any) => api.put('/budgets', data), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['budgets'] }); setBudgetForm({ ...budgetForm, limit: '' }); } });
  const mutBulk = useMutation({ mutationFn: async (data: any) => api.post('/transactions/bulk', data), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['transactions'] }) });

  // Handlers
  const handleTypeChange = (newType: string) => {
    const valid = newType === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    setForm({ ...form, type: newType, category: valid.includes(form.category) ? form.category : valid[0] });
  };

  const handleEditClick = (tx: Transaction) => {
    const isInc = tx.type?.toUpperCase().includes('INCOME');
    setForm({ title: tx.title, amount: tx.amount.toString(), category: tx.category, type: isInc ? 'INCOME' : 'EXPENSE', date: tx.date.split('T')[0] });
    setEditingId(tx.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const lines = (evt.target?.result as string).split('\n').filter(l => l.trim());
      const newTxs = lines.slice(1).map(l => {
        const [date, title, amount, category, type] = l.split(',');
        return { date: date ? new Date(date).toISOString() : new Date().toISOString(), title, amount: parseFloat(amount), category, type: type?.trim() };
      }).filter(t => !isNaN(t.amount) && t.title);
      if (newTxs.length) mutBulk.mutate({ transactions: newTxs });
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCsvExport = () => {
    const csv = ['Date,Title,Amount,Category,Type\n'].concat(filteredTransactions.map(t => `${t.date.split('T')[0]},${t.title},${t.amount},${t.category},${t.type}`)).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `finsight_${cashFlowRange.toLowerCase()}_export.csv`; a.click(); URL.revokeObjectURL(url);
  };

  React.useEffect(() => { if (transactions.length) fetchAiInsight(); }, [filter.month]);
  const fetchAiInsight = async () => {
    setLoadingAi(true);
    try {
      const headers: Record<string, string> = {};
      if (savedAiKey) { headers['X-AI-Key'] = savedAiKey; headers['X-AI-Provider'] = savedAiProvider; }
      const res = await api.get(`/insights?month=${filter.month}`, { headers });
      setAiInsight(res.data.insight);
      setAiProviderUsed(res.data.provider || '');
    } catch (error: any) {
      setAiInsight(error.response?.data?.detail || 'Network error connecting to AI.');
      setAiProviderUsed('');
    }
    setLoadingAi(false);
  };

  // Timeframe Window & Granularity Calculation
  const activeCurrency = userProfile?.currency || 'BDT';
  const fmt = (amt: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: activeCurrency }).format(amt);
  const isIncome = (type: string) => type?.toUpperCase().includes('INCOME');

  const [anchorYearStr, anchorMonthStr] = filter.month.split('-');
  const anchorYear = parseInt(anchorYearStr, 10) || new Date().getUTCFullYear();
  const anchorMonthIdx = (parseInt(anchorMonthStr, 10) || (new Date().getUTCMonth() + 1)) - 1;

  const endDate = new Date(Date.UTC(anchorYear, anchorMonthIdx + 1, 0, 23, 59, 59, 999));
  let startDate = new Date(Date.UTC(anchorYear, anchorMonthIdx, 1, 0, 0, 0, 0));

  if (cashFlowRange === '7D') {
    startDate = new Date(Date.UTC(anchorYear, anchorMonthIdx + 1, 0 - 6, 0, 0, 0, 0));
  } else if (cashFlowRange === '3M') {
    startDate = new Date(Date.UTC(anchorYear, anchorMonthIdx - 2, 1, 0, 0, 0, 0));
  } else if (cashFlowRange === '1Y') {
    startDate = new Date(Date.UTC(anchorYear, anchorMonthIdx - 11, 1, 0, 0, 0, 0));
  } else if (cashFlowRange === '5Y') {
    startDate = new Date(Date.UTC(anchorYear - 4, 0, 1, 0, 0, 0, 0));
  } else if (cashFlowRange === '10Y') {
    startDate = new Date(Date.UTC(anchorYear - 9, 0, 1, 0, 0, 0, 0));
  }

  const rangeTxs = transactions.filter(t => {
    const d = new Date(t.date);
    return d >= startDate && d <= endDate;
  });

  const currentMonthTxs = transactions.filter(t => t.date.startsWith(filter.month));
  const income = rangeTxs.filter(t => isIncome(t.type)).reduce((acc, t) => acc + Number(t.amount), 0);
  const expense = rangeTxs.filter(t => !isIncome(t.type)).reduce((acc, t) => acc + Number(t.amount), 0);

  const filteredTransactions = rangeTxs.filter(t => {
    if (filter.type !== 'ALL' && ((filter.type === 'INCOME') !== isIncome(t.type))) return false;
    if (filter.search && !t.title.toLowerCase().includes(filter.search.toLowerCase())) return false;
    return true;
  });

  // Monthly budget progress stays anchored to the selected month's spending
  const monthlySpentByCategory = currentMonthTxs.filter(t => !isIncome(t.type)).reduce((acc: any, t) => {
    acc[t.category] = (acc[t.category] || 0) + Number(t.amount);
    return acc;
  }, {});

  // Breakdown pie chart reflects the active timeframe
  const rangeSpentByCategory = rangeTxs.filter(t => !isIncome(t.type)).reduce((acc: any, t) => {
    acc[t.category] = (acc[t.category] || 0) + Number(t.amount);
    return acc;
  }, {});
  const breakdownData = Object.keys(rangeSpentByCategory).map((key, i) => ({
    name: key,
    value: rangeSpentByCategory[key],
    color: ['#0284C7', '#10B981', '#0EA5E9', '#F59E0B', '#8B5CF6', '#EF4444'][i % 6],
  }));

  // Chronological Bucket Aggregation for Cash Flow AreaChart
  const flowBuckets: Record<string, { sortKey: string; date: string; INCOME: number; EXPENSE: number }> = {};
  rangeTxs.forEach(t => {
    const d = new Date(t.date);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const day = d.getUTCDate();

    let sortKey = '';
    let label = '';

    if (cashFlowRange === '7D' || cashFlowRange === '1M') {
      sortKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    } else if (cashFlowRange === '3M' || cashFlowRange === '1Y') {
      sortKey = `${y}-${String(m + 1).padStart(2, '0')}`;
      label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    } else if (cashFlowRange === '5Y') {
      const q = Math.floor(m / 3) + 1;
      sortKey = `${y}-Q${q}`;
      label = `${y} Q${q}`;
    } else {
      sortKey = `${y}`;
      label = `${y}`;
    }

    if (!flowBuckets[sortKey]) {
      flowBuckets[sortKey] = { sortKey, date: label, INCOME: 0, EXPENSE: 0 };
    }
    flowBuckets[sortKey][isIncome(t.type) ? 'INCOME' : 'EXPENSE'] += Number(t.amount);
  });

  const cashFlowData = Object.values(flowBuckets).sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const rangeBadgeLabel =
    cashFlowRange === '1M'
      ? filter.month
      : `${RANGE_OPTIONS.find(r => r.id === cashFlowRange)?.title} ending ${filter.month}`;

  if (isLoading) return <div className="min-h-screen bg-background flex items-center justify-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-background p-8 font-sans pb-24">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div className="flex items-center text-primary">
          <svg className="w-8 h-8 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 22h20L12 2zm0 4.5l6.5 13h-13L12 6.5z" /></svg>
          <h1 className="text-2xl font-bold text-textMain">FinSight 2.0</h1>
          {userProfile?.name && <span className="ml-4 text-sm text-textMuted border-l pl-4 border-gray-300">Welcome, {userProfile.name}</span>}
        </div>
        <div className="flex items-center gap-6">
          <select value={activeCurrency} onChange={(e) => mutCurrency.mutate(e.target.value)} className="bg-white border border-gray-200 text-sm rounded-lg px-2 py-1 outline-none">
            {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {userProfile?.is_admin && <Link to="/admin" className="flex items-center text-teal-600 font-medium"><ShieldAlert className="w-5 h-5 mr-1" /> Admin</Link>}
          <button onClick={() => { queryClient.clear(); logout(); }} className="flex items-center text-textMuted hover:text-danger"><LogOut className="w-5 h-5 mr-1" /> Logout</button>
        </div>
      </div>

      {/* Phase 5 & Hybrid RAG Navigation Bar */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-gray-200 pb-4">
        {[
          { id: 'overview', label: 'Cash Flow & Ledger', icon: Wallet },
          { id: 'wealth', label: 'Wealth, FDR & Loans', icon: Landmark },
          { id: 'rag', label: 'Hybrid AI Analyst', icon: Bot },
          { id: 'settings', label: 'Tax & Settings', icon: Settings },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as typeof activeTab)}
            className={`flex items-center px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              activeTab === id
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface text-textMuted hover:text-textMain'
            }`}
          >
            <Icon className="w-4 h-4 mr-2" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'wealth' && <WealthDashboard currency={activeCurrency} />}
      {activeTab === 'rag' && <HybridRagChat />}
      {activeTab === 'settings' && (
        <ProfileTaxSettings onCurrencyChange={(c) => mutCurrency.mutate(c)} />
      )}

      {activeTab === 'overview' && (
        <>
          {/* KPI Cards (Synced to Active Timeframe) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 mb-6">
            <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
              <div className="flex text-textMuted mb-2 items-center text-sm font-medium"><Wallet className="w-4 h-4 mr-2 shrink-0" /> <span className="truncate">Net Flow ({rangeBadgeLabel})</span></div>
              <div className="text-xl sm:text-2xl 2xl:text-3xl font-bold text-textMain tabular-nums truncate" title={fmt(income - expense)}>{fmt(income - expense)}</div>
            </div>
            <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
              <div className="flex text-textMuted mb-2 items-center text-sm font-medium"><TrendingDown className="w-4 h-4 mr-2 shrink-0" /> <span className="truncate">Income ({cashFlowRange})</span></div>
              <div className="text-xl sm:text-2xl 2xl:text-3xl font-bold text-success tabular-nums truncate" title={fmt(income)}>{fmt(income)}</div>
            </div>
            <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
              <div className="flex text-textMuted mb-2 items-center text-sm font-medium"><TrendingUp className="w-4 h-4 mr-2 shrink-0" /> <span className="truncate">Expense ({cashFlowRange})</span></div>
              <div className="text-xl sm:text-2xl 2xl:text-3xl font-bold text-danger tabular-nums truncate" title={fmt(expense)}>{fmt(expense)}</div>
            </div>
            <div className="bg-surface p-5 rounded-2xl shadow-card min-w-0">
              <div className="flex text-textMuted mb-2 items-center text-sm font-medium"><PieIcon className="w-4 h-4 mr-2 shrink-0" /> <span className="truncate">Breakdown ({cashFlowRange})</span></div>
              <div className="h-24 flex items-center justify-center">
                {breakdownData.length ? (
                  <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={breakdownData} innerRadius={25} outerRadius={40} dataKey="value" stroke="none">{breakdownData.map((e, i) => <Cell key={i} fill={e.color} />)}</Pie><Tooltip contentStyle={{ borderRadius: '8px', border: 'none' }} /></PieChart></ResponsiveContainer>
                ) : <span className="text-xs text-textMuted">No expenses</span>}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column: Cash Flow & Forms */}
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-surface p-6 rounded-2xl shadow-card flex flex-col justify-between">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                  <div>
                    <h3 className="text-lg font-bold text-textMain">Cash Flow Overview</h3>
                    <p className="text-xs text-textMuted">{rangeBadgeLabel}</p>
                  </div>
                  <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
                    {RANGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.title}
                        onClick={() => setCashFlowRange(opt.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                          cashFlowRange === opt.id
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-64 mb-6">
                  {cashFlowData.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={cashFlowData}>
                        <defs>
                          <linearGradient id="cInc" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10B981" stopOpacity={0.2} /><stop offset="95%" stopColor="#10B981" stopOpacity={0} /></linearGradient>
                          <linearGradient id="cExp" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#0284C7" stopOpacity={0.2} /><stop offset="95%" stopColor="#0284C7" stopOpacity={0} /></linearGradient>
                        </defs>
                        <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                        <Tooltip cursor={{ stroke: '#cbd5e1', strokeDasharray: '4 4' }} contentStyle={{ borderRadius: '8px', border: 'none' }} />
                        <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                        <Area type="monotone" name="Income" dataKey="INCOME" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#cInc)" />
                        <Area type="monotone" name="Expense" dataKey="EXPENSE" stroke="#0284C7" strokeWidth={2} fillOpacity={1} fill="url(#cExp)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : <div className="h-full flex items-center justify-center text-sm text-textMuted">No data for selected timeframe</div>}
                </div>

                <div className={`border-t border-gray-100 pt-4 transition-colors ${editingId ? 'bg-yellow-50/50 -mx-6 px-6 pb-2 rounded-b-2xl' : ''}`}>
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="text-sm font-bold text-textMain">{editingId ? 'Edit Transaction' : 'Quick Add Transaction'}</h3>
                    {editingId && <button onClick={resetForm} className="text-xs text-gray-500 hover:text-gray-700">Cancel Edit</button>}
                  </div>
                  <form onSubmit={e => { e.preventDefault(); mutTx.mutate({ ...form, amount: parseFloat(form.amount), date: new Date(form.date).toISOString() }); }} className="flex gap-3 flex-wrap">
                    <input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className="px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary" />
                    <input type="text" required placeholder="Title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className="flex-1 min-w-[120px] px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary" />
                    <input type="number" step="0.01" required placeholder="Amount" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className="w-24 px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary" />
                    <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary">
                      {(form.type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select value={form.type} onChange={e => handleTypeChange(e.target.value)} className="px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary">
                      <option value="EXPENSE">Expense</option><option value="INCOME">Income</option>
                    </select>
                    <button type="submit" disabled={mutTx.isPending} className={`p-2 rounded-lg text-white ${editingId ? 'bg-yellow-500' : 'bg-primary'}`}>{editingId ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}</button>
                  </form>
                </div>
              </div>
            </div>

            {/* Right Column: AI & Budgets */}
            <div className="space-y-6">
              <div className="bg-primary p-6 rounded-2xl shadow-card text-white">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex items-center"><Sparkles className="w-5 h-5 mr-2" /><span className="font-semibold">Monthly AI Snapshot</span></div>
                  <button onClick={() => setShowKeySettings(!showKeySettings)} className="flex items-center text-xs bg-white/15 px-2 py-1 rounded-lg"><Key className="w-3.5 h-3.5 mr-1" /> {savedAiKey ? 'Custom Key' : 'Use Your Key'}</button>
                </div>
                {showKeySettings && (
                  <div className="mb-4 p-3 rounded-xl bg-black/20 text-xs space-y-2">
                    <p className="text-white/90">Add a free Groq or Gemini key to bypass rate limits.</p>
                    <form onSubmit={e => { e.preventDefault(); const t = keyInput.trim(); localStorage.setItem('finsight_ai_key', t); localStorage.setItem('finsight_ai_provider', providerInput); setSavedAiKey(t); setSavedAiProvider(providerInput); setShowKeySettings(false); }} className="flex gap-2">
                      <select value={providerInput} onChange={e => setProviderInput(e.target.value as 'groq')} className="px-2 py-1 rounded bg-white text-gray-900 focus:outline-none"><option value="groq">Groq</option><option value="gemini">Gemini</option></select>
                      <input type="password" placeholder="Key..." value={keyInput} onChange={e => setKeyInput(e.target.value)} className="flex-1 px-2 py-1 rounded bg-white text-gray-900 focus:outline-none" />
                      <button type="submit" className="px-3 py-1 rounded bg-white text-primary font-semibold">Save</button>
                    </form>
                  </div>
                )}
                {aiInsight ? (
                  <div><p className="text-sm leading-relaxed mb-3">{aiInsight}</p><div className="flex justify-between text-[11px] text-white/75 pt-2 border-t border-white/15"><span>{aiProviderUsed && `Powered by ${aiProviderUsed}`}</span><button onClick={fetchAiInsight} disabled={loadingAi}>{loadingAi ? 'Analyzing...' : 'Regenerate'}</button></div></div>
                ) : (
                  <div><p className="text-sm text-white/85 mb-4">Requires at least 3 transactions.</p><button onClick={fetchAiInsight} disabled={loadingAi} className="bg-white text-primary px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-100 disabled:opacity-70">{loadingAi ? 'Analyzing...' : 'Generate Insight'}</button></div>
                )}
              </div>

              <div className="bg-surface p-6 rounded-2xl shadow-card">
                <h3 className="text-lg font-bold text-textMain mb-4 flex items-center"><Target className="w-5 h-5 mr-2 text-primary" /> Monthly Budgets ({filter.month})</h3>
                <div className="space-y-4 mb-4">
                  {budgets.map(b => {
                    const spent = monthlySpentByCategory[b.category] || 0;
                    const pct = Math.min(100, (spent / b.monthly_limit) * 100);
                    const color = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';
                    return (
                      <div key={b.id}>
                        <div className="flex justify-between text-xs font-medium mb-1"><span className="text-textMain">{b.category}</span><span className="text-textMuted">{fmt(spent)} / {fmt(b.monthly_limit)}</span></div>
                        <div className="w-full bg-gray-100 rounded-full h-2"><div className={`${color} h-2 rounded-full transition-all`} style={{ width: `${pct}%` }} /></div>
                      </div>
                    );
                  })}
                  {!budgets.length && <p className="text-sm text-textMuted text-center">No budgets set.</p>}
                </div>
                <form onSubmit={e => { e.preventDefault(); mutBudget.mutate({ category: budgetForm.category, monthly_limit: parseFloat(budgetForm.limit) }); }} className="flex gap-2 border-t border-gray-100 pt-4">
                  <select value={budgetForm.category} onChange={e => setBudgetForm({ ...budgetForm, category: e.target.value })} className="px-2 py-1.5 border rounded-lg text-xs bg-white outline-none">
                    {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input type="number" required placeholder="Limit" value={budgetForm.limit} onChange={e => setBudgetForm({ ...budgetForm, limit: e.target.value })} className="flex-1 px-2 py-1.5 border rounded-lg text-xs bg-white outline-none" />
                  <button type="submit" disabled={mutBudget.isPending} className="bg-gray-900 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-800">Set</button>
                </form>
              </div>
            </div>
          </div>

          {/* Filter Bar & List */}
          <div className="mt-6 bg-surface p-6 rounded-2xl shadow-card">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-4">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-textMain">Transactions</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-textMuted">
                  {filteredTransactions.length} in {cashFlowRange}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-2.5 top-2 text-gray-400" />
                  <input type="text" placeholder="Search title..." value={filter.search} onChange={e => setFilter({ ...filter, search: e.target.value })} className="pl-8 pr-3 py-1.5 text-sm border rounded-lg outline-none focus:ring-1" />
                </div>
                <div className="flex items-center gap-1 bg-white border rounded-lg p-1">
                  <button onClick={() => { const d = new Date(filter.month + '-01'); d.setMonth(d.getMonth() - 1); setFilter({ ...filter, month: d.toISOString().slice(0, 7) }); }} className="px-2 py-0.5 text-gray-500 hover:bg-gray-100 rounded cursor-pointer">&lt;</button>
                  <input type="month" value={filter.month} onChange={e => setFilter({ ...filter, month: e.target.value })} className="px-1 py-1 text-sm outline-none bg-transparent w-36 text-center cursor-pointer" />
                  <button onClick={() => { const d = new Date(filter.month + '-01'); d.setMonth(d.getMonth() + 1); setFilter({ ...filter, month: d.toISOString().slice(0, 7) }); }} className="px-2 py-0.5 text-gray-500 hover:bg-gray-100 rounded cursor-pointer">&gt;</button>
                </div>
                <div className="flex bg-gray-100 p-1 rounded-lg">
                  <button onClick={() => setFilter({ ...filter, type: 'ALL' })} className={`px-3 py-1 text-xs font-medium rounded-md ${filter.type === 'ALL' ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}>All</button>
                  <button onClick={() => setFilter({ ...filter, type: 'INCOME' })} className={`px-3 py-1 text-xs font-medium rounded-md ${filter.type === 'INCOME' ? 'bg-white shadow text-emerald-600' : 'text-gray-500'}`}>In</button>
                  <button onClick={() => setFilter({ ...filter, type: 'EXPENSE' })} className={`px-3 py-1 text-xs font-medium rounded-md ${filter.type === 'EXPENSE' ? 'bg-white shadow text-red-500' : 'text-gray-500'}`}>Out</button>
                </div>
                <div className="flex gap-2">
                  <button onClick={handleCsvExport} className="flex items-center text-xs bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg text-gray-700 transition-colors"><Download className="w-3.5 h-3.5 mr-1" /> Export CSV</button>
                  <button onClick={() => fileInputRef.current?.click()} className="flex items-center text-xs bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg text-gray-700 transition-colors"><Upload className="w-3.5 h-3.5 mr-1" /> Import CSV</button>
                  <input type="file" accept=".csv" ref={fileInputRef} onChange={handleCsvImport} className="hidden" />
                </div>
              </div>
            </div>

            <div className="space-y-2 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {!filteredTransactions.length && <p className="text-sm text-textMuted text-center py-8">No matching transactions.</p>}
              {filteredTransactions.map(tx => (
                <div key={tx.id} className="flex justify-between items-center text-sm border border-gray-100 p-3 rounded-xl hover:border-gray-200 group transition-colors bg-white">
                  <div className="flex-1">
                    <p className="font-semibold text-textMain">{tx.title}</p>
                    <p className="text-xs text-textMuted">{tx.category} • {new Date(tx.date).toLocaleDateString('en-US', { timeZone: 'UTC' })}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className={`font-bold ${isIncome(tx.type) ? 'text-success' : 'text-danger'}`}>{isIncome(tx.type) ? '+' : '-'}{fmt(tx.amount)}</span>
                    <div className="flex space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => handleEditClick(tx)} className="text-gray-400 hover:text-blue-500"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => delTx.mutate(tx.id)} disabled={delTx.isPending} className="text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
