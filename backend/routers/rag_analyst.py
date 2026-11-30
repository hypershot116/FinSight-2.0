import os
import re
import json
import io
import httpx
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from sqlalchemy import text
from pydantic import BaseModel
from pypdf import PdfReader

from database import get_db
from auth import get_current_user
import models

router = APIRouter(prefix="/api", tags=["Hybrid RAG Analyst"])

SCHEMA_CONTEXT = """
PostgreSQL Tables (ALWAYS filter every table by user_id = :uid):
1. transactions (id, user_id, amount, title, category, type, date)
   - type is PostgreSQL enum transactiontype ('INCOME' or 'EXPENSE'). Use type::text = 'EXPENSE' or type::text = 'INCOME'.
   - Categories include: 'Salary', 'Tax', 'Debt', 'Housing', 'Subscriptions', 'Food', 'Transport', 'General'.
2. accounts (id, user_id, institution, account_type, balance, credit_limit, interest_rate, maturity_date)
   - account_type values: 'SAVINGS', 'CHECKING', 'CREDIT', 'FDR'.
   - For 'CREDIT', balance is statement debt owed and credit_limit is max limit.
3. loans (id, user_id, loan_type, name, principal, remaining_balance, apr, term_months, monthly_emi)
   - loan_type values: 'AUTO', 'MORTGAGE', 'PERSONAL'.
4. tax_profiles (id, user_id, tax_year, estimated_annual_gross, total_tax_withheld)
"""

FORBIDDEN_SQL_KEYWORDS = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|CREATE|REPLACE|EXECUTE|COPY|VACUUM)\b",
    re.IGNORECASE,
)


class HybridQueryRequest(BaseModel):
    question: str
    provider: str = "gemini"  # gemini | groq | openai | anthropic
    api_key: Optional[str] = None


def _chunk_text(raw_text: str, chunk_size: int = 800, overlap: int = 120) -> List[str]:
    cleaned = re.sub(r"\s+", " ", raw_text).strip()
    if not cleaned:
        return []
    chunks = []
    start = 0
    while start < len(cleaned):
        end = start + chunk_size
        chunks.append(cleaned[start:end])
        start += max(1, chunk_size - overlap)
    return chunks


def _get_embedding(text_input: str, override_gemini_key: Optional[str] = None) -> Optional[List[float]]:
    gemini_key = override_gemini_key or os.getenv("GEMINI_API_KEY")
    openai_key = os.getenv("OPENAI_API_KEY")

    if gemini_key:
        for model_name in ("gemini-embedding-001", "text-embedding-004"):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:embedContent?key={gemini_key}"
            payload = {
                "model": f"models/{model_name}",
                "content": {"parts": [{"text": text_input}]},
                "outputDimensionality": 768,
            }
            try:
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(url, json=payload)
                    if resp.status_code == 200:
                        values = resp.json().get("embedding", {}).get("values")
                        if values and len(values) == 768:
                            return values
            except Exception:
                continue

    if openai_key:
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    "https://api.openai.com/v1/embeddings",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": "text-embedding-3-small",
                        "input": text_input,
                        "dimensions": 768,
                    },
                )
                if resp.status_code == 200:
                    values = resp.json()["data"][0]["embedding"]
                    if len(values) == 768:
                        return values
        except Exception:
            pass

    return None


def _call_llm(
    system_prompt: str,
    user_prompt: str,
    provider: str = "gemini",
    api_key: Optional[str] = None,
    json_mode: bool = False,
) -> str:
    prov = (provider or "gemini").lower().strip()

    if prov == "gemini":
        key = api_key or os.getenv("GEMINI_API_KEY")
        if not key:
            raise HTTPException(status_code=400, detail="Missing GEMINI_API_KEY")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={key}"
        gen_cfg: Dict[str, Any] = {"temperature": 0.1}
        if json_mode:
            gen_cfg["responseMimeType"] = "application/json"
        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }
        with httpx.Client(timeout=30.0) as client:
            r = client.post(url, json=body)
            if r.status_code != 200:
                raise HTTPException(status_code=502, detail=f"Gemini API error: {r.text[:250]}")
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]

    if prov in ("groq", "openai"):
        is_groq = prov == "groq"
        key = api_key or os.getenv("GROQ_API_KEY" if is_groq else "OPENAI_API_KEY")
        if not key:
            raise HTTPException(status_code=400, detail=f"Missing {prov.upper()}_API_KEY")
        endpoint = (
            "https://api.groq.com/openai/v1/chat/completions"
            if is_groq
            else "https://api.openai.com/v1/chat/completions"
        )
        model_id = "openai/gpt-oss-120b" if is_groq else "gpt-4o-mini"
        body: Dict[str, Any] = {
            "model": model_id,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        with httpx.Client(timeout=30.0) as client:
            r = client.post(endpoint, headers={"Authorization": f"Bearer {key}"}, json=body)
            if r.status_code != 200:
                raise HTTPException(status_code=502, detail=f"{prov} API error: {r.text[:250]}")
            return r.json()["choices"][0]["message"]["content"]

    if prov == "anthropic":
        key = api_key or os.getenv("ANTHROPIC_API_KEY")
        if not key:
            raise HTTPException(status_code=400, detail="Missing ANTHROPIC_API_KEY")
        with httpx.Client(timeout=30.0) as client:
            r = client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": "claude-3-5-haiku-latest",
                    "max_tokens": 1024,
                    "temperature": 0.1,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                },
            )
            if r.status_code != 200:
                raise HTTPException(status_code=502, detail=f"Anthropic API error: {r.text[:250]}")
            return r.json()["content"][0]["text"]

    raise HTTPException(status_code=400, detail=f"Unsupported provider: {provider}")


def _validate_and_clean_sql(raw_sql: str) -> str:
    cleaned = raw_sql.strip()
    cleaned = re.sub(r"^```(?:sql)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip().rstrip(";")

    if not re.match(r"^(SELECT|WITH)\b", cleaned, re.IGNORECASE):
        raise ValueError("Only SELECT or WITH read queries are permitted.")
    if ";" in cleaned:
        raise ValueError("Multiple SQL statements are not permitted.")
    if FORBIDDEN_SQL_KEYWORDS.search(cleaned):
        raise ValueError("Forbidden SQL keyword detected.")
    if ":uid" not in cleaned:
        raise ValueError("Query must enforce tenant isolation with user_id = :uid.")
    return cleaned


def _backfill_missing_embeddings(db: Session, user_id: int, gemini_key: Optional[str] = None):
    unembedded = (
        db.query(models.DocumentChunk)
        .filter(models.DocumentChunk.user_id == user_id, models.DocumentChunk.embedding.is_(None))
        .limit(15)
        .all()
    )
    if not unembedded:
        return
    updated = False
    for chunk in unembedded:
        vec = _get_embedding(chunk.chunk_text, override_gemini_key=gemini_key)
        if vec:
            chunk.embedding = vec
            updated = True
    if updated:
        db.commit()


@router.get("/documents")
def list_user_documents(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    rows = db.execute(
        text("""
            SELECT
                source_filename,
                MAX(doc_category) AS doc_category,
                COUNT(*) AS chunk_count,
                MAX(created_at) AS uploaded_at
            FROM document_chunks
            WHERE user_id = :uid
            GROUP BY source_filename
            ORDER BY uploaded_at DESC
        """),
        {"uid": current_user.id},
    ).fetchall()

    return {
        "documents": [
            {
                "filename": r.source_filename,
                "category": r.doc_category,
                "chunks": r.chunk_count,
                "uploaded_at": r.uploaded_at.isoformat() if r.uploaded_at else None,
            }
            for r in rows
        ]
    }


@router.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    doc_category: str = Form("RECEIPT"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    filename = file.filename or "uploaded_document.txt"
    raw_bytes = await file.read()

    if filename.lower().endswith(".pdf"):
        reader = PdfReader(io.BytesIO(raw_bytes))
        extracted = "\n".join(page.extract_text() or "" for page in reader.pages)
    else:
        extracted = raw_bytes.decode("utf-8", errors="ignore")

    chunks = _chunk_text(extracted)
    if not chunks:
        raise HTTPException(status_code=400, detail="Could not extract readable text from file.")

    # Remove older chunks with the same filename for clean re-uploads
    db.query(models.DocumentChunk).filter(
        models.DocumentChunk.user_id == current_user.id,
        models.DocumentChunk.source_filename == filename,
    ).delete()

    embedded_count = 0
    for ch in chunks:
        vec = _get_embedding(ch)
        if vec:
            embedded_count += 1
        db.add(
            models.DocumentChunk(
                user_id=current_user.id,
                source_filename=filename,
                doc_category=doc_category.upper(),
                chunk_text=ch,
                embedding=vec,
            )
        )
    db.commit()

    return {
        "filename": filename,
        "chunks_stored": len(chunks),
        "vector_embedded": embedded_count,
    }


@router.delete("/documents/{filename}")
def delete_document(
    filename: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deleted = (
        db.query(models.DocumentChunk)
        .filter(
            models.DocumentChunk.user_id == current_user.id,
            models.DocumentChunk.source_filename == filename,
        )
        .delete()
    )
    db.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"message": f"Deleted {filename}"}


@router.post("/ai/hybrid-query")
def run_hybrid_rag_query(
    payload: HybridQueryRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    gemini_override = payload.api_key if payload.provider.lower() == "gemini" else None
    _backfill_missing_embeddings(db, current_user.id, gemini_key=gemini_override)

    # 1. Intent Classification
    router_sys = (
        "Classify the user's personal finance question into one of three routes:\n"
        "- SQL_ONLY: Totals, sums, counts, averages, monthly comparisons, account balances, credit utilization, loans, tax numbers.\n"
        "- VECTOR_ONLY: Questions about warranties, return policies, receipts, bank rules, penalties, maturity conditions.\n"
        "- HYBRID: Requires BOTH ledger/account numbers AND policy/receipt document text.\n"
        'Return strict JSON: {"route": "SQL_ONLY" | "VECTOR_ONLY" | "HYBRID", "reason": "short reason"}'
    )
    route = "HYBRID"
    route_reason = "Defaulted to hybrid retrieval"
    try:
        raw_route = _call_llm(router_sys, question, payload.provider, payload.api_key, json_mode=True)
        parsed = json.loads(raw_route)
        candidate = parsed.get("route", "").upper()
        if candidate in ("SQL_ONLY", "VECTOR_ONLY", "HYBRID"):
            route = candidate
            route_reason = parsed.get("reason", route_reason)
    except Exception:
        pass

    sql_query_used: Optional[str] = None
    sql_rows: List[Dict[str, Any]] = []
    retrieved_docs: List[Dict[str, Any]] = []

    # 2A. Guarded Text-to-SQL Path
    if route in ("SQL_ONLY", "HYBRID"):
        sql_sys = (
            "You are a PostgreSQL expert. Write a single read-only SELECT query answering the user's question.\n"
            f"{SCHEMA_CONTEXT}\n"
            "Rules:\n"
            "1. Output ONLY raw SQL (no markdown, no explanation).\n"
            "2. EVERY table referenced MUST filter by user_id = :uid.\n"
            "3. Limit rows to at most 25.\n"
            "4. Never use INSERT, UPDATE, DELETE, DROP, or ALTER."
        )
        raw_sql = _call_llm(sql_sys, question, payload.provider, payload.api_key, json_mode=False)
        for attempt in range(2):
            try:
                clean_sql = _validate_and_clean_sql(raw_sql)
                res = db.execute(text(clean_sql), {"uid": current_user.id})
                cols = list(res.keys())
                sql_rows = [
                    {col: (float(val) if hasattr(val, "quantize") else str(val) if not isinstance(val, (int, float, bool, type(None))) else val) for col, val in zip(cols, r)}
                    for r in res.fetchall()
                ]
                sql_query_used = clean_sql
                break
            except Exception as err:
                if attempt == 0:
                    repair_prompt = f"Question: {question}\nBroken SQL: {raw_sql}\nPostgreSQL Error: {err}\nFix the SQL query:"
                    raw_sql = _call_llm(sql_sys, repair_prompt, payload.provider, payload.api_key, json_mode=False)
                else:
                    sql_query_used = f"-- SQL execution skipped after retry: {err}"

    # 2B. Semantic Vector Retrieval Path (with keyword fallback if no embedding API key is active)
    if route in ("VECTOR_ONLY", "HYBRID"):
        q_vec = _get_embedding(question, override_gemini_key=gemini_override)
        if q_vec:
            vec_literal = "[" + ",".join(f"{x:.6f}" for x in q_vec) + "]"
            doc_rows = db.execute(
                text("""
                    SELECT
                        source_filename,
                        doc_category,
                        chunk_text,
                        ROUND((1 - (embedding <=> CAST(:vec AS vector)))::numeric, 4) AS similarity
                    FROM document_chunks
                    WHERE user_id = :uid AND embedding IS NOT NULL
                    ORDER BY embedding <=> CAST(:vec AS vector)
                    LIMIT 4
                """),
                {"uid": current_user.id, "vec": vec_literal},
            ).fetchall()
            retrieved_docs = [
                {
                    "filename": r.source_filename,
                    "category": r.doc_category,
                    "similarity": float(r.similarity),
                    "excerpt": r.chunk_text,
                }
                for r in doc_rows
            ]
        else:
            keywords = [w for w in re.findall(r"[a-zA-Z0-9]{3,}", question.lower()) if w not in ("what", "how", "the", "for", "and", "with", "does")]
            all_chunks = db.query(models.DocumentChunk).filter(models.DocumentChunk.user_id == current_user.id).all()
            scored = []
            for ch in all_chunks:
                hay = (ch.source_filename + " " + ch.chunk_text).lower()
                hits = sum(1 for kw in keywords if kw in hay)
                scored.append((hits, ch))
            scored.sort(key=lambda x: x[0], reverse=True)
            retrieved_docs = [
                {
                    "filename": ch.source_filename,
                    "category": ch.doc_category,
                    "similarity": round(min(0.99, 0.50 + 0.1 * hits), 2),
                    "excerpt": ch.chunk_text,
                }
                for hits, ch in scored[:3]
            ]

    # 3. Grounded Answer Synthesis
    synth_sys = (
        "You are FinSight 2.0, a precise personal wealth and financial document analyst. "
        "Answer using ONLY the SQL query results and Document excerpts provided. "
        "Cite exact figures from SQL rows and cite document filenames when referencing policy or warranty rules. "
        "If data is missing, state that clearly without guessing."
    )
    synth_user = (
        f"User Question: {question}\n\n"
        f"SQL Query Executed: {sql_query_used or 'None'}\n"
        f"SQL Results: {json.dumps(sql_rows, default=str)}\n\n"
        f"Retrieved Document Excerpts: {json.dumps(retrieved_docs, default=str)}"
    )
    final_answer = _call_llm(synth_sys, synth_user, payload.provider, payload.api_key, json_mode=False)

    return {
        "answer": final_answer,
        "trace": {
            "route": route,
            "reason": route_reason,
            "sql_query": sql_query_used,
            "sql_row_count": len(sql_rows),
            "sql_rows": sql_rows[:10],
            "retrieved_docs": retrieved_docs,
        },
    }
