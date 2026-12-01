import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { FileText, Upload, Sparkles, Send, Database, Trash2 } from 'lucide-react';

interface DocMeta {
  filename: string;
  category: string;
  chunks: number;
}

interface TracePayload {
  route: string;
  reason: string;
  sql_query: string | null;
  sql_row_count: number;
  retrieved_docs: {
    filename: string;
    category: string;
    similarity: number;
    excerpt: string;
  }[];
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  trace?: TracePayload;
}

const SAMPLE_PROMPTS = [
  'Compare my total salary income vs. rent and food spend in 2026.',
  'What is the warranty coverage and return window on my ASUS monitor?',
  'What is my City Bank Amex utilization and what late fee applies if I miss a due date?',
];

export const HybridRagChat: React.FC = () => {
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [provider, setProvider] = useState<string>(
    () => localStorage.getItem('finsight_ai_provider') || 'gemini'
  );
  const [customApiKey, setCustomApiKey] = useState<string>(
    () => localStorage.getItem('finsight_ai_key') || ''
  );
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [docCategory, setDocCategory] = useState('RECEIPT');

  const loadDocs = async () => {
    const res = await api.get('/api/documents');
    setDocs(res.data.documents || []);
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('doc_category', docCategory);
      await api.post('/api/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await loadDocs();
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteDoc = async (filename: string) => {
    await api.delete(`/api/documents/${encodeURIComponent(filename)}`);
    loadDocs();
  };

  const askQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setQuestion('');
    setBusy(true);

    try {
      const res = await api.post('/api/ai/hybrid-query', {
        question: trimmed,
        provider,
        api_key: customApiKey.trim() || null,
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.data.answer, trace: res.data.trace },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Error: ${err.response?.data?.detail || err.message || 'Query failed'}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Document Knowledge Vault */}
      <div className="bg-surface p-6 rounded-2xl shadow-card space-y-4 min-w-0">
        <div>
          <h3 className="text-lg font-bold text-textMain flex items-center">
            <FileText className="w-5 h-5 mr-2 text-primary" /> Document Vault (pgvector)
          </h3>
          <p className="text-xs text-textMuted mt-1">
            Upload PDF or TXT receipts, warranties, or bank terms for semantic RAG retrieval.
          </p>
        </div>

        <div className="space-y-2.5">
          <select
            value={docCategory}
            onChange={(e) => setDocCategory(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg text-xs bg-white outline-none"
          >
            <option value="RECEIPT">Receipt / Invoice</option>
            <option value="WARRANTY">Warranty Certificate</option>
            <option value="POLICY">Credit Card / Bank Policy</option>
            <option value="STATEMENT">FDR / Loan Statement</option>
          </select>

          <label className="flex items-center justify-center w-full py-2.5 px-3 rounded-lg bg-primary text-white text-xs font-medium cursor-pointer hover:opacity-95">
            <Upload className="w-4 h-4 mr-1.5" />
            {uploading ? 'Embedding Chunks...' : 'Upload PDF or TXT'}
            <input type="file" accept=".pdf,.txt" className="hidden" onChange={handleUpload} disabled={uploading} />
          </label>
        </div>

        <div className="space-y-2 pt-3 border-t border-gray-100">
          <div className="text-xs font-semibold text-textMuted">Indexed Documents ({docs.length})</div>
          {docs.map((d) => (
            <div key={d.filename} className="p-3 rounded-xl border border-gray-100 bg-white flex justify-between items-center gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-textMain truncate">{d.filename}</div>
                <div className="text-[11px] text-textMuted">
                  {d.category} • {d.chunks} chunk(s)
                </div>
              </div>
              <button
                onClick={() => handleDeleteDoc(d.filename)}
                className="text-gray-400 hover:text-red-500 shrink-0"
                title="Delete document"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Agentic Hybrid RAG Chat */}
      <div className="lg:col-span-2 bg-surface p-6 rounded-2xl shadow-card flex flex-col justify-between min-h-[540px] min-w-0">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div>
              <h3 className="text-lg font-bold text-textMain flex items-center">
                <Sparkles className="w-5 h-5 mr-2 text-primary" /> Agentic Text-to-SQL + Vector RAG
              </h3>
              <p className="text-xs text-textMuted">
                Routes math queries to PostgreSQL and document clauses to pgvector
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="px-2.5 py-1.5 border rounded-lg text-xs bg-white outline-none"
              >
                <option value="gemini">Gemini 3.5 Flash-Lite (Free)</option>
                <option value="groq">Groq GPT-OSS-120B (Free)</option>
                <option value="openai">OpenAI GPT-4o-mini (BYOK)</option>
                <option value="anthropic">Claude 3.5 Haiku (BYOK)</option>
              </select>
              <input
                type="password"
                placeholder="Optional API Key"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                className="w-36 px-2.5 py-1.5 border rounded-lg text-xs bg-white outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((sp) => (
              <button
                key={sp}
                onClick={() => askQuestion(sp)}
                className="text-left text-xs px-3 py-1.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
              >
                {sp}
              </button>
            ))}
          </div>

          <div className="space-y-3 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
            {messages.length === 0 && (
              <div className="text-sm text-textMuted py-12 text-center">
                Ask any question across your 2026 ledger, loans, FDRs, or uploaded receipts.
              </div>
            )}
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-xl text-sm ${
                  m.role === 'user'
                    ? 'bg-primary text-white ml-10'
                    : 'bg-white border border-gray-100 text-textMain mr-4'
                }`}
              >
                <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>

                {m.trace && (
                  <details className="mt-3 pt-2.5 border-t border-gray-100 text-xs text-textMuted">
                    <summary className="cursor-pointer font-semibold text-primary flex items-center gap-1">
                      <Database className="w-3.5 h-3.5 inline" /> Execution Trace • Route: {m.trace.route} (
                      {m.trace.sql_row_count} SQL rows, {m.trace.retrieved_docs.length} doc chunks)
                    </summary>
                    <div className="mt-2 space-y-2">
                      <div>
                        <span className="font-medium text-textMain">Router Reason:</span> {m.trace.reason}
                      </div>
                      {m.trace.sql_query && (
                        <pre className="p-2.5 rounded-lg bg-gray-900 text-emerald-300 text-[11px] overflow-x-auto">
                          {m.trace.sql_query}
                        </pre>
                      )}
                      {m.trace.retrieved_docs.map((doc, dIdx) => (
                        <div key={dIdx} className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
                          <div className="font-semibold text-primary">
                            {doc.filename} (similarity: {doc.similarity})
                          </div>
                          <div className="text-gray-600 mt-1">{doc.excerpt}</div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          className="flex gap-2 pt-3 border-t border-gray-100 mt-4"
        >
          <input
            className="flex-1 px-3.5 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-1 focus:ring-primary"
            placeholder="Ask about spending totals, loan balances, or receipt warranties..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium flex items-center hover:opacity-95 disabled:opacity-60"
          >
            <Send className="w-4 h-4 mr-1.5" /> {busy ? 'Analyzing...' : 'Ask'}
          </button>
        </form>
      </div>
    </div>
  );
};
