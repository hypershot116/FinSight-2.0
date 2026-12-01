# FinSight 2.0 — Personal Wealth & Agentic Hybrid RAG Finance Platform

Full-stack personal finance, wealth management, and AI document analyst built with **React 19, TypeScript, Tailwind CSS, Framer Motion, FastAPI, and PostgreSQL (`pgvector`)**.

- **Live Web App:** https://fin-sight-2-0-two.vercel.app
- **Backend API:** https://finsight-2-0-api.onrender.com
- **Swagger UI (API Docs):** https://finsight-2-0-api.onrender.com/docs

## Core Features
- **Obsidian & Cobalt Liquid-Glass UI (120 FPS / 60 FPS):** Cobalt liquid-silk hero banner, matte obsidian bento cards, and GPU-composited Framer Motion transitions (`transform`/`opacity`) with spring pill navigation and micro-shake feedback banners.
- **Cash Flow & Interactive Ledger:** Multi-timeframe analytics (**7D, 1M, 3M, 1Y, 5Y, 10Y**), area & donut charts, quick add/edit/delete transactions, search/type filters, **CSV Import & Export**, and monthly category budgets.
- **Wealth, FDR & Loan Amortization:** Checking, Savings, Credit Cards (utilization % and warnings), Fixed Deposit Receipts (interest & maturity projections), Auto/Mortgage/Personal loans (EMI & payoff progress), and net worth timeline.
- **Agentic Hybrid AI Analyst (Text-to-SQL + `pgvector` RAG):** Routes queries across `SQL_ONLY`, `VECTOR_ONLY`, and `HYBRID` paths with tenant-isolated PostgreSQL generation, automatic SQL error-repair rollback, 768-dim PDF/TXT indexing, execution traces, and **Groq / Gemini / OpenAI / Anthropic** (including BYOK).
- **Monthly AI Snapshot, Tax & Auth:** One-click monthly AI insights, annual tax estimation, multi-currency support (`BDT`, `USD`, `EUR`, `GBP`), JWT auth, admin dashboard, and **Demo Login**.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, TanStack Query, Recharts, `react-markdown`, `remark-gfm`
- **Backend & DB:** FastAPI, SQLAlchemy, Pydantic, PyPDF, PostgreSQL + `pgvector` (Neon)
- **Hosting:** Vercel (Frontend) & Render (Backend)
