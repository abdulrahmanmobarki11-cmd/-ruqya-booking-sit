"use client";
import { useState } from "react";

/** اختيار يوم مفتوح ثم موعد متاح فيه (يُستخدم لإعادة الجدولة في لوحة الإدارة). */
export function SlotPicker({ days, idPrefix }: { days: { day: string; label: string }[]; idPrefix: string }) {
  const [day, setDay] = useState("");
  const [slots, setSlots] = useState<{ start: string; label: string }[] | null>(null);
  async function load(d: string) {
    setDay(d); setSlots(null);
    if (!d) return;
    const r = await fetch(`/api/availability?day=${d}`, { cache: "no-store" });
    const j = await r.json();
    setSlots((j.periods ?? []).flatMap((p: { label: string; slots: { start: string; label: string; available: boolean }[] }) =>
      p.slots.filter((s) => s.available).map((s) => ({ start: s.start, label: `${p.label} — ${s.label}` }))));
  }
  return (
    <div className="filters">
      <div className="field"><label htmlFor={`${idPrefix}-d`}>اليوم الجديد</label>
        <select id={`${idPrefix}-d`} name="newDay" value={day} onChange={(e) => load(e.target.value)}>
          <option value="">—</option>{days.map((d) => <option key={d.day} value={d.day}>{d.label}</option>)}
        </select></div>
      <div className="field"><label htmlFor={`${idPrefix}-s`}>الموعد الجديد</label>
        <select id={`${idPrefix}-s`} name="newSlot" disabled={!slots?.length}>
          {!day ? <option value="">اختر اليوم أولًا</option> : !slots ? <option>جارٍ التحميل…</option> : slots.length === 0 ? <option value="">لا مواعيد متاحة</option> :
            slots.map((s) => <option key={s.start} value={s.start}>{s.label}</option>)}
        </select></div>
    </div>
  );
}
