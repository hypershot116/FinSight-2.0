import React, { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  PieChart as PieIcon,
  Sparkles,
  LogOut,
  Plus,
  ShieldAlert,
  Trash2,
  Pencil,
  Check,
  Key,
  Download,
  Upload,
  Target,
  Search,
  Landmark,
  Bot,
  Settings,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { WealthDashboard } from '../components/WealthDashboard';
import { HybridRagChat } from '../components/HybridRagChat';
import { ProfileTaxSettings } from '../components/ProfileTaxSettings';
import {
  SNAPPY_EASE,
  SPRING_PILL,
  TabPanelTransition,
  NavPillIndicator,
  BentoStagger,
  BentoCard,
  FeedbackBanner,
  QuickPopover,
} from '../components/MotionPrimitives';

interface Transaction {
  id: number;
  amount: number;
  title: string;
  category: string;
  type: string;
  date: string;
}
interface Budget {
  id: number;
  category: string;
  monthly_limit: number;
}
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
const CHART_COLORS = ['#38BDF8', '#34D399', '#818CF8', '#FBBF24', '#F472B6', '#FB7185'];

export default function Dashboard() {
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Navigation & UI State
  const [activeTab, setActiveTab] = useState<'overview' | 'wealth' | 'rag' | 'settings'>('overview');
  const [cashFlowRange, setCashFlowRange] = useState<CashFlowRange>('1M');
  const [form, setForm] = useState({
    title: '',
    amount: '',
    category: 'Food',
    type: 'EXPENSE',
    date: new Date().toISOString().split('T')[0],
  });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filter, setFilter] = useState({
    type: 'ALL',
    search: '',
    month: new Date().toISOString().slice(0, 7),
  });
  const [budgetForm, setBudgetForm] = useState({ category: 'Food', limit: '' });
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // AI & BYOK State
  const [aiInsight, setAiInsight] = useState<string>('');
  const [aiProviderUsed, setAiProviderUsed] = useState<string>('');
  const [loadingAi, setLoadingAi] = useState<boolean>(false);
  const [showKeySettings, setShowKeySettings] = useState<boolean>(false);
  const [savedAiKey, setSavedAiKey] = useState<string>(() => localStorage.getItem('finsight_ai_key') || '');
  const [savedAiProvider, setSavedAiProvider] = useState<'groq' | 'gemini'>(
    () => (localStorage.getItem('finsight_ai_provider') as 'groq' | 'gemini') || 'groq'
  );
  const [keyInput, setKeyInput] = useState<string>(savedAiKey);
  const [providerInput, setProviderInput] = useState<'groq' | 'gemini'>(savedAiProvider);

  const flashBanner = (type: 'error' | 'success', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  };

  // Data Fetching
  const { data: userProfile } = useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api.get('/me')).data,
  });
  const { data: transactions = [], isLoading } = useQuery<Transaction[]>({
    queryKey: ['transactions'],
    queryFn: async () => (await api.get('/transactions')).data,
  });
  const { data: budgets = [] } = useQuery<Budget[]>({
    queryKey: ['budgets'],
    queryFn: async () => (await api.get('/budgets')).data,
  });

  // Mutations
  const resetForm = () => {
    setForm({
      title: '',
      amount: '',
      category: 'Food',
      type: 'EXPENSE',
      date: new Date().toISOString().split('T')[0],
    });
    setEditingId(null);
  };

  const mutTx = useMutation({
    mutationFn: async (data: any) =>
      editingId ? api.put(`/transactions/${editingId}`, data) : api.post('/transactions', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      flashBanner('success', editingId ? 'Transaction updated.' : 'Transaction added.');
      resetForm();
    },
    onError: (err: any) => {
      flashBanner('error', err?.response?.data?.detail || 'Failed to save transaction.');
    },
  });

  const delTx = useMutation({
    mutationFn: async (id: number) => api.delete(`/transactions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      flashBanner('success', 'Transaction removed.');
    },
    onError: (err: any) => {
      flashBanner('error', err?.response?.data?.detail || 'Could not delete transaction.');
    },
  });

  const mutCurrency = useMutation({
    mutationFn: async (c: string) => api.put('/me/currency', { currency: c }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  const mutBudget = useMutation({
    mutationFn: async (data: any) => api.put('/budgets', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      setBudgetForm({ ...budgetForm, limit: '' });
      flashBanner('success', 'Monthly budget saved.');
    },
    onError: (err: any) => {
      flashBanner('error', err?.response?.data?.detail || 'Failed to update budget.');
    },
  });

  const mutBulk = useMutation({
    mutationFn: async (data: any) => api.post('/transactions/bulk', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      flashBanner('success', 'CSV transactions imported.');
    },
    onError: () => flashBanner('error', 'CSV import failed. Check column format.'),
  });

  // Handlers
  const handleTypeChange = (newType: string) => {
    const valid = newType === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    setForm({
      ...form,
      type: newType,
      category: valid.includes(form.category) ? form.category : valid[0],
    });
  };

  const quickPresetForm = (presetType: 'INCOME' | 'EXPENSE') => {
    setActiveTab('overview');
    handleTypeChange(presetType);
    window.setTimeout(() => {
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      titleInputRef.current?.focus();
    }, 120);
  };

  const handleEditClick = (tx: Transaction) => {
    const isInc = tx.type?.toUpperCase().includes('INCOME');
    setForm({
      title: tx.title,
      amount: tx.amount.toString(),
      category: tx.category,
      type: isInc ? 'INCOME' : 'EXPENSE',
      date: tx.date.split('T')[0],
    });
    setEditingId(tx.id);
    window.setTimeout(() => {
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      titleInputRef.current?.focus();
    }, 80);
  };

  const handleCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const lines = (evt.target?.result as string).split('\n').filter((l) => l.trim());
      const newTxs = lines
        .slice(1)
        .map((l) => {
          const [date, title, amount, category, type] = l.split(',');
          return {
            date: date ? new Date(date).toISOString() : new Date().toISOString(),
            title,
            amount: parseFloat(amount),
            category,
            type: type?.trim(),
          };
        })
        .filter((t) => !isNaN(t.amount) && t.title);
      if (newTxs.length) mutBulk.mutate({ transactions: newTxs });
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCsvExport = () => {
    const csv = ['Date,Title,Amount,Category,Type\n']
      .concat(
        filteredTransactions.map(
          (t) => `${t.date.split('T')[0]},${t.title},${t.amount},${t.category},${t.type}`
        )
      )
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finsight_${cashFlowRange.toLowerCase()}_export.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  React.useEffect(() => {
    if (transactions.length) fetchAiInsight();
  }, [filter.month]);

  const fetchAiInsight = async () => {
    setLoadingAi(true);
    try {
      const headers: Record<string, string> = {};
      if (savedAiKey) {
        headers['X-AI-Key'] = savedAiKey;
        headers['X-AI-Provider'] = savedAiProvider;
      }
      const res = await api.get(`/insights?month=${filter.month}`, { headers });
      setAiInsight(res.data.insight);
      setAiProviderUsed(res.data.provider || '');
    } catch (error: any) {
      const errMsg = error.response?.data?.detail || 'Network error connecting to AI.';
      setAiInsight(errMsg);
      setAiProviderUsed('');
    }
    setLoadingAi(false);
  };

  // Timeframe Window & Granularity Calculation
  const activeCurrency = userProfile?.currency || 'BDT';
  const fmt = (amt: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: activeCurrency }).format(amt);
  const isIncome = (type: string) => type?.toUpperCase().includes('INCOME');

  const [anchorYearStr, anchorMonthStr] = filter.month.split('-');
  const anchorYear = parseInt(anchorYearStr, 10) || new Date().getUTCFullYear();
  const anchorMonthIdx = (parseInt(anchorMonthStr, 10) || new Date().getUTCMonth() + 1) - 1;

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

  const rangeTxs = transactions.filter((t) => {
    const d = new Date(t.date);
    return d >= startDate && d <= endDate;
  });

  const currentMonthTxs = transactions.filter((t) => t.date.startsWith(filter.month));
  const income = rangeTxs.filter((t) => isIncome(t.type)).reduce((acc, t) => acc + Number(t.amount), 0);
  const expense = rangeTxs.filter((t) => !isIncome(t.type)).reduce((acc, t) => acc + Number(t.amount), 0);
  const netFlow = income - expense;
  const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : 0;

  const filteredTransactions = rangeTxs.filter((t) => {
    if (filter.type !== 'ALL' && (filter.type === 'INCOME') !== isIncome(t.type)) return false;
    if (filter.search && !t.title.toLowerCase().includes(filter.search.toLowerCase())) return false;
    return true;
  });

  const monthlySpentByCategory = currentMonthTxs
    .filter((t) => !isIncome(t.type))
    .reduce((acc: any, t) => {
      acc[t.category] = (acc[t.category] || 0) + Number(t.amount);
      return acc;
    }, {});

  const rangeSpentByCategory = rangeTxs
    .filter((t) => !isIncome(t.type))
    .reduce((acc: any, t) => {
      acc[t.category] = (acc[t.category] || 0) + Number(t.amount);
      return acc;
    }, {});

  const breakdownData = Object.keys(rangeSpentByCategory).map((key, i) => ({
    name: key,
    value: rangeSpentByCategory[key],
    color: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const flowBuckets: Record<string, { sortKey: string; date: string; INCOME: number; EXPENSE: number }> = {};
  rangeTxs.forEach((t) => {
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
      : `${RANGE_OPTIONS.find((r) => r.id === cashFlowRange)?.title} ending ${filter.month}`;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 font-medium">
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping mr-3" />
        Syncing Financial Ledger...
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 sm:px-6 lg:px-8 pt-5 pb-24 max-w-[1440px] mx-auto">
      {/* Global Toast / Error Feedback Banner (120fps spring + micro-shake) */}
      <div className="fixed top-4 right-4 z-50 w-full max-w-sm pointer-events-none">
        <FeedbackBanner
          message={banner?.text}
          type={banner?.type || 'info'}
          className={`pointer-events-auto px-4 py-3 rounded-2xl text-xs font-semibold backdrop-blur-xl border shadow-2xl ${
            banner?.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
          }`}
        />
      </div>

      {/* Cobalt Liquid-Silk Hero Banner + Floating Glass Navigation */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: SNAPPY_EASE }}
        className="cobalt-liquid-hero rounded-3xl p-5 sm:p-7 mb-6 will-change-transform"
      >
        {/* Liquid Silk SVG Wave Mesh */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-55 mix-blend-screen"
        >
          <defs>
            <linearGradient id="silkWave1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="silkWave2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.5" />
              <stop offset="60%" stopColor="#2563eb" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M-80,320 C180,140 340,390 610,190 C840,20 1010,270 1280,110 L1280,440 L-80,440 Z"
            fill="url(#silkWave1)"
          />
          <path
            d="M-60,90 C240,260 440,-20 720,170 C950,320 1090,90 1280,220 L1280,0 L-60,0 Z"
            fill="url(#silkWave2)"
          />
        </svg>

        {/* Top Bar inside Hero: Brand + Floating Pill Nav + Account Controls */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 mb-7">
          {/* Brand Mark */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-lg">
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2L2 22h20L12 2zm0 4.5l6.5 13h-13L12 6.5z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">FinSight 2.0</h1>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-blue-100 border border-white/20">
                  Live
                </span>
              </div>
              {userProfile?.name && (
                <p className="text-xs text-blue-100/80">Welcome, {userProfile.name}</p>
              )}
            </div>
          </div>

          {/* Floating Glass Pill Navigation (120fps Spring layoutId) */}
          <nav
            aria-label="Primary Workspace"
            className="flex flex-wrap items-center gap-1 p-1.5 rounded-full bg-slate-950/35 backdrop-blur-xl border border-white/15 shadow-inner"
          >
            {[
              { id: 'overview', label: 'Cash Flow & Ledger', icon: Wallet },
              { id: 'wealth', label: 'Wealth, FDR & Loans', icon: Landmark },
              { id: 'rag', label: 'Hybrid AI Analyst', icon: Bot },
              { id: 'settings', label: 'Tax & Settings', icon: Settings },
            ].map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id as typeof activeTab)}
                  className={`relative z-10 flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    active ? 'text-slate-950' : 'text-blue-100/85 hover:text-white'
                  }`}
                >
                  {active && (
                    <NavPillIndicator
                      layoutId="activeMainTabPill"
                      className="bg-white shadow-md"
                    />
                  )}
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Currency, Admin, Logout */}
          <div className="flex items-center gap-2.5">
            <select
              aria-label="Currency"
              value={activeCurrency}
              onChange={(e) => mutCurrency.mutate(e.target.value)}
              className="!bg-slate-950/40 !border-white/20 !text-white text-xs font-semibold rounded-full px-3 py-2 backdrop-blur-md cursor-pointer focus:outline-none"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {userProfile?.is_admin && (
              <Link
                to="/admin"
                className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold bg-emerald-400/20 text-emerald-100 border border-emerald-300/30 hover:bg-emerald-400/30 transition-colors"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Admin</span>
              </Link>
            )}

            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                queryClient.clear();
                logout();
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-slate-950/35 hover:bg-rose-500/30 text-white border border-white/15 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </motion.button>
          </div>
        </div>

        {/* Hero Main Content: Left Total Balance & Quick Actions | Right 2x2 Frosted Glass Stat Tiles */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          {/* Left Hero Metric */}
          <div className="lg:col-span-6 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-100/85 mb-2">
              <span>Net Cash Flow</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold text-white">
                {rangeBadgeLabel}
              </span>
            </div>

            <motion.div
              key={`${activeCurrency}-${cashFlowRange}-${filter.month}-${netFlow}`}
              initial={{ opacity: 0.5, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: SNAPPY_EASE }}
              className="text-3xl sm:text-4xl xl:text-5xl font-extrabold tracking-tight text-white tabular-nums truncate mb-4"
              title={fmt(netFlow)}
            >
              {fmt(netFlow)}
            </motion.div>

            {/* Quick Action Pills & Anchor Month Switcher */}
            <div className="flex flex-wrap items-center gap-2.5">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.12 }}
                type="button"
                onClick={() => quickPresetForm('INCOME')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-slate-950 text-xs font-bold shadow-lg hover:bg-blue-50 transition-colors cursor-pointer"
              >
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                <span>+ Add Income</span>
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.12 }}
                type="button"
                onClick={() => quickPresetForm('EXPENSE')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-950/40 hover:bg-slate-950/60 text-white border border-white/20 text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-300" />
                <span>- Add Expense</span>
              </motion.button>

              <div className="flex items-center gap-1 bg-slate-950/35 border border-white/15 rounded-full px-2 py-1 backdrop-blur-md">
                <button
                  type="button"
                  aria-label="Previous Month"
                  onClick={() => {
                    const d = new Date(filter.month + '-01');
                    d.setMonth(d.getMonth() - 1);
                    setFilter({ ...filter, month: d.toISOString().slice(0, 7) });
                  }}
                  className="p-1 text-blue-100 hover:text-white rounded-full cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="month"
                  value={filter.month}
                  onChange={(e) => setFilter({ ...filter, month: e.target.value })}
                  className="!bg-transparent !border-0 text-xs font-semibold !text-white px-1 w-32 text-center focus:outline-none cursor-pointer"
                />
                <button
                  type="button"
                  aria-label="Next Month"
                  onClick={() => {
                    const d = new Date(filter.month + '-01');
                    d.setMonth(d.getMonth() + 1);
                    setFilter({ ...filter, month: d.toISOString().slice(0, 7) });
                  }}
                  className="p-1 text-blue-100 hover:text-white rounded-full cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 2x2 Frosted Glass Stat Tiles (Responsive, Never Overflows) */}
          <div className="lg:col-span-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-950/30 backdrop-blur-xl border border-white/15 p-3.5 sm:p-4 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-medium text-blue-100/80 mb-1">
                <span className="truncate">Income ({cashFlowRange})</span>
                <TrendingDown className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              </div>
              <div
                className="text-base sm:text-xl xl:text-2xl font-bold text-white tabular-nums truncate"
                title={fmt(income)}
              >
                {fmt(income)}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/30 backdrop-blur-xl border border-white/15 p-3.5 sm:p-4 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-medium text-blue-100/80 mb-1">
                <span className="truncate">Expense ({cashFlowRange})</span>
                <TrendingUp className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              </div>
              <div
                className="text-base sm:text-xl xl:text-2xl font-bold text-white tabular-nums truncate"
                title={fmt(expense)}
              >
                {fmt(expense)}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/30 backdrop-blur-xl border border-white/15 p-3.5 sm:p-4 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-medium text-blue-100/80 mb-1">
                <span className="truncate">Savings Margin</span>
                <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              </div>
              <div className="text-base sm:text-xl xl:text-2xl font-bold text-emerald-300 tabular-nums truncate">
                {savingsRate >= 0 ? `+${savingsRate}%` : `${savingsRate}%`}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/30 backdrop-blur-xl border border-white/15 p-3.5 sm:p-4 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-medium text-blue-100/80 mb-1">
                <span className="truncate">Ledger Entries</span>
                <PieIcon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              </div>
              <div className="text-base sm:text-xl xl:text-2xl font-bold text-white tabular-nums truncate">
                {rangeTxs.length}{' '}
                <span className="text-xs font-normal text-blue-100/70">in {cashFlowRange}</span>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Active Tab Content with 120 FPS GPU-Composited Tab Transitions */}
      <TabPanelTransition activeKey={activeTab}>
        {activeTab === 'wealth' && <WealthDashboard currency={activeCurrency} />}
        {activeTab === 'rag' && <HybridRagChat />}
        {activeTab === 'settings' && (
          <ProfileTaxSettings onCurrencyChange={(c) => mutCurrency.mutate(c)} />
        )}

        {activeTab === 'overview' && (
          <BentoStagger className="space-y-6">
            {/* Primary Bento Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left 8 Cols: Cash Flow AreaChart + Quick Add Transaction */}
              <BentoCard className="lg:col-span-8 obsidian-bento-card rounded-3xl p-6 flex flex-col justify-between min-w-0">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                  <div>
                    <h2 className="text-lg font-bold text-white">Cash Flow Overview</h2>
                    <p className="text-xs text-slate-400">{rangeBadgeLabel}</p>
                  </div>

                  {/* Animated Timeframe Selector */}
                  <div className="flex items-center gap-1 bg-white/[0.04] border border-white/10 p-1 rounded-full">
                    {RANGE_OPTIONS.map((opt) => {
                      const active = cashFlowRange === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.title}
                          onClick={() => setCashFlowRange(opt.id)}
                          className={`relative z-10 px-3 py-1 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                            active ? 'text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {active && (
                            <NavPillIndicator
                              layoutId="cashFlowRangePill"
                              className="bg-blue-600 shadow-sm"
                            />
                          )}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dark-Mode Area Chart */}
                <div className="h-64 mb-6">
                  {cashFlowData.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={cashFlowData}>
                        <defs>
                          <linearGradient id="cIncDark" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#34D399" stopOpacity={0.32} />
                            <stop offset="95%" stopColor="#34D399" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="cExpDark" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.32} />
                            <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="date"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: '#94A3B8' }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          width={56}
                        />
                        <Tooltip
                          cursor={{ stroke: 'rgba(148,163,184,0.3)', strokeDasharray: '4 4' }}
                          contentStyle={{
                            backgroundColor: 'rgba(11, 16, 28, 0.94)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '14px',
                            color: '#F8FAFC',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          name="Income"
                          dataKey="INCOME"
                          stroke="#34D399"
                          strokeWidth={2.2}
                          fillOpacity={1}
                          fill="url(#cIncDark)"
                        />
                        <Area
                          type="monotone"
                          name="Expense"
                          dataKey="EXPENSE"
                          stroke="#38BDF8"
                          strokeWidth={2.2}
                          fillOpacity={1}
                          fill="url(#cExpDark)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      No cash flow entries for {rangeBadgeLabel}
                    </div>
                  )}
                </div>

                {/* Quick Add / Edit Transaction Bar */}
                <div
                  className={`border-t border-white/10 pt-4 transition-colors ${
                    editingId ? 'bg-amber-500/10 -mx-6 px-6 pb-3 rounded-b-3xl' : ''
                  }`}
                >
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      {editingId ? 'Editing Transaction' : 'Quick Add Transaction'}
                    </h3>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetForm}
                        className="text-xs text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutTx.mutate({
                        ...form,
                        amount: parseFloat(form.amount),
                        date: new Date(form.date).toISOString(),
                      });
                    }}
                    className="flex gap-2.5 flex-wrap"
                  >
                    <input
                      type="date"
                      required
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                      className="px-3 py-2 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                    <input
                      ref={titleInputRef}
                      type="text"
                      required
                      placeholder="Title (e.g., Salary, Grocery)"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="flex-1 min-w-[140px] px-3 py-2 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="Amount"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      className="w-28 px-3 py-2 rounded-xl text-xs tabular-nums outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="px-3 py-2 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/50"
                    >
                      {(form.type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={form.type}
                      onChange={(e) => handleTypeChange(e.target.value)}
                      className="px-3 py-2 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/50"
                    >
                      <option value="EXPENSE">Expense</option>
                      <option value="INCOME">Income</option>
                    </select>
                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      type="submit"
                      disabled={mutTx.isPending}
                      className={`px-3.5 py-2 rounded-xl text-white font-semibold text-xs flex items-center gap-1 cursor-pointer ${
                        editingId
                          ? 'bg-amber-500 hover:bg-amber-400'
                          : 'bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/25'
                      }`}
                    >
                      {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      <span>{editingId ? 'Save' : 'Add'}</span>
                    </motion.button>
                  </form>
                </div>
              </BentoCard>

              {/* Right 4 Cols: Category Breakdown + AI Snapshot + Monthly Budgets */}
              <div className="lg:col-span-4 space-y-6 min-w-0">
                {/* Expense Breakdown Bento Card */}
                <BentoCard className="obsidian-bento-card rounded-3xl p-5 min-w-0">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <PieIcon className="w-4 h-4 text-sky-400" />
                      <span>Spending Breakdown ({cashFlowRange})</span>
                    </h3>
                  </div>
                  {breakdownData.length ? (
                    <div className="grid grid-cols-2 items-center gap-2">
                      <div className="h-32">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={breakdownData}
                              innerRadius={30}
                              outerRadius={50}
                              paddingAngle={3}
                              dataKey="value"
                              stroke="none"
                            >
                              {breakdownData.map((e, i) => (
                                <Cell key={i} fill={e.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#0b101c',
                                border: '1px solid rgba(255,255,255,0.12)',
                                borderRadius: '10px',
                                color: '#f8fafc',
                                fontSize: '11px',
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-1.5 min-w-0">
                        {breakdownData.slice(0, 5).map((item) => (
                          <div key={item.name} className="flex items-center justify-between text-xs gap-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="text-slate-300 truncate">{item.name}</span>
                            </div>
                            <span className="text-slate-400 tabular-nums shrink-0">
                              {expense > 0 ? `${Math.round((item.value / expense) * 100)}%` : '0%'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 py-6 text-center">
                      No expenses in selected timeframe.
                    </p>
                  )}
                </BentoCard>

                {/* Cobalt Glass Monthly AI Snapshot Card */}
                <BentoCard className="cobalt-liquid-hero rounded-3xl p-5 text-white min-w-0">
                  <div className="flex justify-between items-center mb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sky-200" />
                      <span className="font-bold text-sm">Monthly AI Snapshot</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowKeySettings(!showKeySettings)}
                      className="flex items-center text-[11px] font-semibold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full border border-white/20 transition-colors cursor-pointer"
                    >
                      <Key className="w-3 h-3 mr-1" />
                      {savedAiKey ? 'Custom Key' : 'Use Your Key'}
                    </button>
                  </div>

                  <QuickPopover open={showKeySettings} className="mb-3">
                    <div className="p-3 rounded-2xl bg-slate-950/60 border border-white/15 text-xs space-y-2 backdrop-blur-xl">
                      <p className="text-blue-100/90">
                        Add a free Groq or Gemini key for instant analysis.
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const t = keyInput.trim();
                          localStorage.setItem('finsight_ai_key', t);
                          localStorage.setItem('finsight_ai_provider', providerInput);
                          setSavedAiKey(t);
                          setSavedAiProvider(providerInput);
                          setShowKeySettings(false);
                          flashBanner('success', 'AI key saved locally.');
                        }}
                        className="flex gap-1.5"
                      >
                        <select
                          value={providerInput}
                          onChange={(e) => setProviderInput(e.target.value as 'groq')}
                          className="px-2 py-1 rounded-lg text-xs"
                        >
                          <option value="groq">Groq</option>
                          <option value="gemini">Gemini</option>
                        </select>
                        <input
                          type="password"
                          placeholder="Paste API key..."
                          value={keyInput}
                          onChange={(e) => setKeyInput(e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1 rounded-lg bg-white text-slate-950 font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </form>
                    </div>
                  </QuickPopover>

                  {aiInsight ? (
                    <div>
                      <p className="text-xs sm:text-sm leading-relaxed text-blue-50 mb-3">
                        {aiInsight}
                      </p>
                      <div className="flex justify-between items-center text-[11px] text-blue-100/75 pt-2.5 border-t border-white/15">
                        <span>{aiProviderUsed && `Powered by ${aiProviderUsed}`}</span>
                        <button
                          type="button"
                          onClick={fetchAiInsight}
                          disabled={loadingAi}
                          className="font-semibold hover:text-white underline cursor-pointer"
                        >
                          {loadingAi ? 'Analyzing...' : 'Regenerate'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="text-xs text-blue-100/85 mb-3">
                        Requires at least 3 transactions in {filter.month}.
                      </p>
                      <button
                        type="button"
                        onClick={fetchAiInsight}
                        disabled={loadingAi}
                        className="bg-white text-slate-950 px-4 py-1.5 rounded-full text-xs font-bold hover:bg-blue-50 disabled:opacity-70 cursor-pointer"
                      >
                        {loadingAi ? 'Analyzing...' : 'Generate Insight'}
                      </button>
                    </div>
                  )}
                </BentoCard>

                {/* Monthly Budgets Bento Card */}
                <BentoCard className="obsidian-bento-card rounded-3xl p-5 min-w-0">
                  <h3 className="text-sm font-bold text-white mb-3.5 flex items-center gap-2">
                    <Target className="w-4 h-4 text-blue-400" />
                    <span>Monthly Budgets ({filter.month})</span>
                  </h3>
                  <div className="space-y-3.5 mb-4">
                    {budgets.map((b) => {
                      const spent = monthlySpentByCategory[b.category] || 0;
                      const pct = Math.min(100, (spent / b.monthly_limit) * 100);
                      const color =
                        pct >= 100
                          ? 'bg-rose-500'
                          : pct >= 80
                          ? 'bg-amber-400'
                          : 'bg-emerald-400';
                      return (
                        <div key={b.id}>
                          <div className="flex justify-between text-xs font-medium mb-1">
                            <span className="text-slate-200">{b.category}</span>
                            <span className="text-slate-400 tabular-nums">
                              {fmt(spent)} / {fmt(b.monthly_limit)}
                            </span>
                          </div>
                          <div className="w-full bg-white/[0.07] rounded-full h-1.5 overflow-hidden">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: pct / 100 }}
                              transition={{ duration: 0.3, ease: SNAPPY_EASE }}
                              style={{ transformOrigin: 'left' }}
                              className={`${color} h-1.5 w-full rounded-full`}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {!budgets.length && (
                      <p className="text-xs text-slate-400 text-center py-2">No budgets set.</p>
                    )}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutBudget.mutate({
                        category: budgetForm.category,
                        monthly_limit: parseFloat(budgetForm.limit),
                      });
                    }}
                    className="flex gap-2 border-t border-white/10 pt-3.5"
                  >
                    <select
                      value={budgetForm.category}
                      onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })}
                      className="px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      required
                      placeholder="Limit"
                      value={budgetForm.limit}
                      onChange={(e) => setBudgetForm({ ...budgetForm, limit: e.target.value })}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    />
                    <button
                      type="submit"
                      disabled={mutBudget.isPending}
                      className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Set
                    </button>
                  </form>
                </BentoCard>
              </div>
            </div>

            {/* Bottom Full-Width Glass Transactions Ledger */}
            <BentoCard className="obsidian-bento-card rounded-3xl p-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-lg font-bold text-white">Transactions</h3>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-500/15 text-sky-300 border border-blue-400/20 tabular-nums">
                    {filteredTransactions.length} in {cashFlowRange}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search title..."
                      value={filter.search}
                      onChange={(e) => setFilter({ ...filter, search: e.target.value })}
                      className="pl-8 pr-3 py-1.5 text-xs rounded-full outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                  </div>

                  {/* Animated Type Segmented Pill */}
                  <div className="flex bg-white/[0.04] border border-white/10 p-1 rounded-full">
                    {[
                      { id: 'ALL', label: 'All' },
                      { id: 'INCOME', label: 'In' },
                      { id: 'EXPENSE', label: 'Out' },
                    ].map((seg) => {
                      const active = filter.type === seg.id;
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onClick={() => setFilter({ ...filter, type: seg.id })}
                          className={`relative z-10 px-3 py-1 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                            active ? 'text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {active && (
                            <NavPillIndicator
                              layoutId="txTypeFilterPill"
                              className="bg-blue-600"
                            />
                          )}
                          {seg.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCsvExport}
                      className="flex items-center text-xs bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-3 py-1.5 rounded-full text-slate-200 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 mr-1.5" /> Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center text-xs bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-3 py-1.5 rounded-full text-slate-200 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 mr-1.5" /> Import CSV
                    </button>
                    <input
                      type="file"
                      accept=".csv"
                      ref={fileInputRef}
                      onChange={handleCsvImport}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
                <AnimatePresence initial={false}>
                  {!filteredTransactions.length && (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No matching transactions.
                    </p>
                  )}
                  {filteredTransactions.map((tx) => {
                    const inc = isIncome(tx.type);
                    return (
                      <motion.div
                        key={tx.id}
                        layout="position"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.14, ease: SNAPPY_EASE }}
                        className="flex justify-between items-center text-sm border border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.05] hover:border-white/15 px-4 py-3 rounded-2xl group transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                              inc
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/20'
                                : 'bg-sky-500/15 text-sky-300 border border-sky-400/20'
                            }`}
                          >
                            {tx.category.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-100 truncate">{tx.title}</p>
                            <p className="text-xs text-slate-400">
                              {tx.category} •{' '}
                              {new Date(tx.date).toLocaleDateString('en-US', { timeZone: 'UTC' })}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <span
                            className={`font-bold tabular-nums ${
                              inc ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {inc ? '+' : '-'}
                            {fmt(tx.amount)}
                          </span>
                          <div className="flex items-center gap-2 opacity-70 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => handleEditClick(tx)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => delTx.mutate(tx.id)}
                              disabled={delTx.isPending}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </BentoCard>
          </BentoStagger>
        )}
      </TabPanelTransition>
    </div>
  );
}
