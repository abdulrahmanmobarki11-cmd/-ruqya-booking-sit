"use client";
import { useState } from "react";

export function TemplatePreview({ name, label, initial, sample }: { name: string; label: string; initial: string; sample: { [k: string]: string } }) {
  const [v, setV] = useState(initial);
  const rendered = v.replace(/\{(\w+)\}/g, (m, k: string) => sample[k] ?? m);
  return (
    <div className="grid-2" style={{ marginBottom: 12 }}>
      <div className="field"><label htmlFor={name}>{label}</label><textarea id={name} name={name} value={v} onChange={(e) => setV(e.target.value)} /></div>
      <div><div className="small muted" style={{ marginBottom: 6 }}>معاينة ببيانات تجريبية</div><div className="msg assistant" style={{ maxWidth: "100%" }}>{rendered}</div></div>
    </div>
  );
}
