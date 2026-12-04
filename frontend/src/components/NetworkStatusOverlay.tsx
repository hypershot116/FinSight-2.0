import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { WifiOff, Wifi, Loader2, RefreshCw, ServerCrash } from 'lucide-react';
import { api, subscribeNetworkState, type ConnectionIssue } from '../api';

const AUTH_PATHS = ['/login', '/register', '/forgot-password', '/reset-password'];

export function NetworkStatusOverlay() {
  const { pathname } = useLocation();
  const isAuthScreen = AUTH_PATHS.some((p) => pathname.startsWith(p));

  const [issue, setIssue] = useState<ConnectionIssue>(null);
  const [backOnline, setBackOnline] = useState(false);
  const [activeCount, setActiveCount] = useState(0);
  const [showSlowModal, setShowSlowModal] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const hadIssueRef = useRef(false);

  useEffect(() => {
    return subscribeNetworkState(({ activeCount: count, issue: nextIssue }) => {
      setActiveCount(count);
      setNetworkIssue(nextIssue);
    });
    function setNetworkIssue(nextIssue: ConnectionIssue) {
      setIssue(nextIssue);
      if (nextIssue !== null) {
        hadIssueRef.current = true;
        setBackOnline(false);
      } else if (hadIssueRef.current) {
        hadIssueRef.current = false;
        setBackOnline(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!issue) return;
    const id = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      api.get('/status', { timeout: 4000 }).catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [issue]);

  useEffect(() => {
    if (!backOnline) return;
    const timer = window.setTimeout(() => setBackOnline(false), 3500);
    return () => window.clearTimeout(timer);
  }, [backOnline]);

  // Only show the blocking loading modal on unauthenticated auth pages (e.g., Demo / Login cold start)
  useEffect(() => {
    if (!isAuthScreen || activeCount <= 0 || issue !== null) {
      setShowSlowModal(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSlowModal(true), 650);
    return () => window.clearTimeout(timer);
  }, [isAuthScreen, activeCount, issue]);

  const handleRetryConnection = async () => {
    setRetrying(true);
    try {
      await api.get('/status', { timeout: 5000 });
    } catch {
      // Interceptor updates issue state automatically
    } finally {
      setRetrying(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {issue !== null && (
          <motion.div
            key="issue-banner"
            initial={{ opacity: 0, y: -28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-md"
          >
            <div className="glass-card rounded-2xl px-4 py-3.5 border border-rose-400/50 shadow-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  {issue === 'offline' ? (
                    <WifiOff className="w-4 h-4 text-rose-600" />
                  ) : (
                    <ServerCrash className="w-4 h-4 text-amber-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900">
                    {issue === 'offline' ? 'No Internet Connection' : 'Server Unreachable'}
                  </p>
                  <p className="text-[11px] font-medium text-slate-700 leading-snug">
                    {issue === 'offline'
                      ? 'Your device is offline. Reconnect to continue.'
                      : 'Cannot reach the API server. Make sure backend is running or waking up.'}
                  </p>
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={handleRetryConnection}
                disabled={retrying}
                className="px-3 py-1.5 rounded-full bg-[#1e242b] !text-white text-[11px] font-bold hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
                <span>{retrying ? 'Checking...' : 'Retry'}</span>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {issue === null && backOnline && (
          <motion.div
            key="online-banner"
            initial={{ opacity: 0, y: -28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-sm"
          >
            <div className="glass-card rounded-2xl px-4 py-3 border border-emerald-400/60 shadow-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  <Wifi className="w-4 h-4 text-emerald-700" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900">Back Online</p>
                  <p className="text-[11px] font-medium text-slate-700 leading-snug">
                    Connection restored. Cloud sync is active.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setBackOnline(false)}
                className="text-[11px] font-bold text-slate-600 hover:text-slate-950 px-2 py-1 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSlowModal && isAuthScreen && issue === null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/25 backdrop-blur-[3px] p-4 pointer-events-none"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              className="glass-card rounded-3xl px-6 py-5 max-w-xs w-full text-center shadow-2xl space-y-2.5"
            >
              <div className="w-10 h-10 rounded-2xl bg-teal-600/15 border border-teal-500/30 flex items-center justify-center mx-auto">
                <Loader2 className="w-5 h-5 text-teal-700 animate-spin" />
              </div>
              <p className="text-sm font-extrabold text-slate-900">Syncing with Cloud...</p>
              <p className="text-[11px] font-medium text-slate-700 leading-relaxed">
                This is taking a moment (waking up server or processing data). Please wait...
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
