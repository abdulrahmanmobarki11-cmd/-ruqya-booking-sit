"use client";

import { useState, useTransition } from "react";
import type { AssistantResult, AssistantTurn, Proposal } from "@/lib/ai/assistant";

export function AssistantChat({ ask, saveProposal, canSave, suggestions }: {
  ask: (history: AssistantTurn[], q: string) => Promise<AssistantResult>;
  saveProposal: (p: Proposal) => Promise<{ ok?: string; error?: string } | undefined>;
  canSave: boolean;
  suggestions: string[];
}) {
  const [turns, setTurns] = useState<(AssistantTurn & { proposals?: Proposal[]; error?: boolean })[]>([]);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<Record<string, string>>({});

  function send(text: string) {
    const question = text.trim();
    if (!question) return;
    const history = turns.filter((t) => !t.error).map(({ role, text }) => ({ role, text }));
    setTurns((t) => [...t, { role: "user", text: question }]);
    setQ("");
    start(async () => {
      const r = await ask(history, question);
      setTurns((t) => [...t, r.ok ? { role: "assistant", text: r.text + (r.warning ? `\n\n${r.warning}` : ""), proposals: r.proposals } : { role: "assistant", text: r.error, error: true }]);
    });
  }

  return (
    <div>
      <div className="chat" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i} className={`msg ${t.role}`} style={t.error ? { background: "var(--danger-soft)", color: "var(--danger)" } : undefined}>
            {t.text}
            {t.proposals?.map((p, j) => (
              <div key={j} className="card" style={{ marginTop: 10, marginBottom: 0 }}>
                <strong>اقتراح تحسين: {p.title}</strong>
                <div className="small">{p.proposal}</div>
                <div className="small muted">الدليل: {p.evidence} · الأثر: {p.expected_impact} · المخاطر: {p.risks}</div>
                {canSave && (saved[`${i}-${j}`] ? <div className="small">{saved[`${i}-${j}`]}</div> : (
                  <button className="btn btn-secondary btn-sm" type="button" onClick={async () => {
                    const r = await saveProposal(p);
                    setSaved((s) => ({ ...s, [`${i}-${j}`]: r?.ok ?? r?.error ?? "" }));
                  }}>حفظ في سجل فرص التحسين</button>
                ))}
              </div>
            ))}
          </div>
        ))}
        {pending && <div className="msg assistant" role="status">جارٍ التفكير…</div>}
      </div>
      <div className="row" style={{ margin: "12px 0" }}>
        {suggestions.map((s) => <button key={s} type="button" className="btn btn-secondary btn-sm" onClick={() => send(s)} disabled={pending}>{s}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <label htmlFor="q">سؤالك</label>
        <textarea id="q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={2000} style={{ minHeight: 80 }}
          placeholder="مثال: كم حجزًا لدينا غدًا؟" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(q); } }} />
        <div className="hint">لا تكتب أسماء العملاء أو أرقامهم أو أي معلومات صحية.</div>
        <button className="btn" disabled={pending || !q.trim()} style={{ marginTop: 8 }}>إرسال</button>
      </form>
    </div>
  );
}
