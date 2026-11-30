# FinSight 2.0 — Personal Wealth Management & Agentic Hybrid RAG Platform

Full-stack personal finance and wealth management platform built with **FastAPI**, **React (TypeScript)**, **PostgreSQL + pgvector (Neon)**, and multi-provider LLM routing (**Gemini 3.5 Flash-Lite**, **Groq**, **OpenAI**, **Anthropic**).

## Core Architecture
- **Agentic Hybrid RAG Analyst:** Routes natural-language queries across `SQL_ONLY`, `VECTOR_ONLY`, and `HYBRID` execution paths—enforcing tenant-scoped read-only Text-to-SQL for exact ledger aggregations and `pgvector` HNSW cosine similarity search for uploaded PDF/TXT receipts, warranties, and bank policies, with a collapsible **Execution Trace** UI.
- **Wealth, FDR & Credit Engine:** Tracks savings/checking accounts, Fixed Deposit Receipts (APY & maturity projections), credit card utilization alerts, and 12-month net worth accumulation.
- **Loan Amortization & Payroll Tax:** Splits EMI payments into principal reduction vs. interest paid, detects recurring burn via **Subscription Radar**, and calculates progressive income tax withholding on salary entries.
- **Multi-Timeframe Cash Flow Analytics:** Dynamic time-bucketing across `1/4 Mo` (7D), `1M`, `1Q` (3M), `1Y`, `5Y`, and `10Y` windows.
