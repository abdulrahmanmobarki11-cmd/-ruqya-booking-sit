"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type DayState = "open" | "full" | "vacation" | "past";
interface DayInfo { day: string; state: DayState; available: number; label: string }
interface SlotInfo { start: string; label: string; available: boolean }
interface PeriodInfo { key: string; label: string; slots: SlotInfo[] }

const WEEK_HEAD = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
const STEP_LABELS = ["اليوم", "الوقت", "البيانات", "المراجعة والدفع"];
const STATE_LABEL: Record<DayState, string> = { open: "متاح", full: "مكتمل الحجز", vacation: "إجازة", past: "غير متاح" };

function monthTitle(day: string) {
  const [y, m] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}
function weekdayOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function BookingWizard(props: {
  today: string; days: DayInfo[]; serviceName: string; priceLabel: string; holdMinutes: number; policyVersion: string;
}) {
  const [step, setStep] = useState(0);
  const [day, setDay] = useState<DayInfo | null>(null);
  const [periods, setPeriods] = useState<PeriodInfo[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slot, setSlot] = useState<SlotInfo | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const firstRender = useRef(true);
  // نقل التركيز لعنوان الخطوة عند الانتقال (لقارئات الشاشة)، لا عند أول تحميل.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [step]);

  const months = useMemo(() => {
    const groups: { title: string; days: DayInfo[] }[] = [];
    for (const d of props.days) {
      const t = monthTitle(d.day);
      if (!groups.length || groups[groups.length - 1].title !== t) groups.push({ title: t, days: [] });
      groups[groups.length - 1].days.push(d);
    }
    return groups;
  }, [props.days]);
  const anyOpen = props.days.some((d) => d.state === "open");

  async function pickDay(d: DayInfo) {
    setDay(d); setSlot(null); setPeriods(null); setFormError(null); setLoadingSlots(true); setStep(1);
    try {
      const res = await fetch(`/api/availability?day=${d.day}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "تعذر تحميل المواعيد");
      setPeriods(j.periods ?? []);
    } catch (e) {
      setFormError((e as Error).message);
      setPeriods([]);
    } finally {
      setLoadingSlots(false);
    }
  }

  function validateDetails() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = "يرجى إدخال الاسم";
    const digits = phone.replace(/[^\d٠-٩+]/g, "");
    if (digits.length < 9) e.phone = "يرجى إدخال رقم جوال صحيح، مثال: 05XXXXXXXX";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit() {
    if (!day || !slot) return;
    if (!consent) { setErrors({ consent: "يجب الموافقة على السياسات قبل الدفع" }); return; }
    setSubmitting(true); setFormError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: day.day, slotStart: slot.start, name, phone, consent: true, policyVersion: props.policyVersion }),
      });
      const j = await res.json();
      if (!res.ok) {
        if (j.fields) { setErrors(j.fields); if (j.fields.name || j.fields.phone) setStep(2); }
        if (j.code === "slot_unavailable") { setSlot(null); await pickDay(day); }
        throw new Error(j.error ?? "تعذر إتمام الحجز");
      }
      window.location.assign(j.checkoutUrl);
    } catch (e) {
      setFormError((e as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <ol className="steps" aria-label="خطوات الحجز">
        {STEP_LABELS.map((l, i) => (
          <li key={l} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : undefined}>{l}</li>
        ))}
      </ol>

      {formError && <div className="alert alert-danger" role="alert">{formError}</div>}

      {step === 0 && (
        <section aria-labelledby="h-day">
          <h2 id="h-day" ref={headingRef} tabIndex={-1}>اختر اليوم</h2>
          {!anyOpen && <div className="alert alert-info">لا توجد أيام متاحة للحجز حاليًا. يُرجى المتابعة لاحقًا أو التواصل معنا.</div>}
          {months.map((m) => {
            const pad = weekdayOf(m.days[0].day);
            return (
              <div className="cal-month" key={m.title}>
                <h3>{m.title}</h3>
                <div className="cal-grid" role="grid" aria-label={m.title}>
                  {WEEK_HEAD.map((w) => <div className="cal-head" key={w} aria-hidden="true">{w}</div>)}
                  {Array.from({ length: pad }).map((_, i) => <div className="cal-empty" key={`e${i}`} />)}
                  {m.days.map((d) => {
                    const num = Number(d.day.slice(8));
                    const open = d.state === "open";
                    return (
                      <button
                        key={d.day} type="button"
                        className={`cal-day ${d.state}${day?.day === d.day ? " selected" : ""}`}
                        disabled={!open}
                        onClick={() => open && pickDay(d)}
                        aria-label={`${d.label} — ${STATE_LABEL[d.state]}${open ? `، ${d.available} موعدًا متاحًا` : ""}`}
                      >
                        <span className="num">{num}</span>
                        <span className="lbl">{d.state === "open" ? `${d.available} متاح` : STATE_LABEL[d.state]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="legend" aria-hidden="true">
            <span className="l-open">متاح</span><span className="l-full">مكتمل الحجز</span><span className="l-vac">إجازة / غير مفتوح</span>
          </div>
        </section>
      )}

      {step === 1 && day && (
        <section aria-labelledby="h-slot">
          <h2 id="h-slot" ref={headingRef} tabIndex={-1}>اختر الوقت — {day.label}</h2>
          <p className="small muted">مدة الجلسة 10 دقائق. الأوقات بتوقيت السعودية.</p>
          {loadingSlots && <p role="status">جارٍ تحميل المواعيد…</p>}
          {periods && periods.length === 0 && !loadingSlots && <div className="alert alert-info">لا توجد مواعيد في هذا اليوم.</div>}
          {periods?.map((p) => (
            <div className="period" key={p.key}>
              <h3>{p.label}</h3>
              <div className="slots">
                {p.slots.map((s) => (
                  <button key={s.start} type="button" className="slot" disabled={!s.available}
                    aria-pressed={slot?.start === s.start} onClick={() => setSlot(s)}
                    aria-label={`${s.label}${s.available ? "" : " — غير متاح"}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {periods && periods.length > 0 && periods.every((p) => p.slots.every((s) => !s.available)) && (
            <div className="alert alert-warning">اكتمل الحجز في هذا اليوم. يُرجى اختيار يوم آخر.</div>
          )}
          <div className="spread" style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(0)}>رجوع</button>
            <button type="button" className="btn" disabled={!slot} onClick={() => setStep(2)}>متابعة</button>
          </div>
        </section>
      )}

      {step === 2 && (
        <form aria-labelledby="h-details" noValidate onSubmit={(e) => { e.preventDefault(); if (validateDetails()) setStep(3); }}>
          <h2 id="h-details" ref={headingRef} tabIndex={-1}>بياناتك</h2>
          <p className="small muted">نطلب الاسم ورقم الجوال فقط لتأكيد الموعد والتواصل بشأنه.</p>
          <div className="field">
            <label htmlFor="name">الاسم</label>
            <input id="name" type="text" autoComplete="name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-err" : undefined} required />
            {errors.name && <div className="error-text" id="name-err">{errors.name}</div>}
          </div>
          <div className="field">
            <label htmlFor="phone">رقم الجوال</label>
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="05XXXXXXXX" value={phone} maxLength={20}
              onChange={(e) => setPhone(e.target.value)} aria-invalid={Boolean(errors.phone)} aria-describedby={`phone-hint${errors.phone ? " phone-err" : ""}`} required />
            <div className="hint" id="phone-hint">يُفضَّل رقم عليه واتساب لاستلام تأكيد الحجز.</div>
            {errors.phone && <div className="error-text" id="phone-err">{errors.phone}</div>}
          </div>
          <div className="spread">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>رجوع</button>
            <button type="submit" className="btn">مراجعة الحجز</button>
          </div>
        </form>
      )}

      {step === 3 && day && slot && (
        <section aria-labelledby="h-review">
          <h2 id="h-review" ref={headingRef} tabIndex={-1}>مراجعة الحجز</h2>
          <table className="summary">
            <tbody>
              <tr><th scope="row">الخدمة</th><td>{props.serviceName}</td></tr>
              <tr><th scope="row">التاريخ</th><td>{day.label}</td></tr>
              <tr><th scope="row">الوقت</th><td>{slot.label} (بتوقيت السعودية) — 10 دقائق</td></tr>
              <tr><th scope="row">الاسم</th><td>{name}</td></tr>
              <tr><th scope="row">الجوال</th><td dir="ltr" style={{ textAlign: "end" }}>{phone}</td></tr>
              <tr className="total"><th scope="row">الإجمالي</th><td>{props.priceLabel}</td></tr>
            </tbody>
          </table>
          <div className="alert alert-info" style={{ marginTop: 16 }}>
            سيُحجز الموعد لك مؤقتًا مدة {props.holdMinutes} دقيقة لإتمام الدفع. لا يتأكد الحجز إلا بعد تأكيد بوابة الدفع لنجاح العملية.
          </div>
          <div className="field">
            <label className="checkbox">
              <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}); }}
                aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? "consent-err" : undefined} />
              <span>
                قرأت <Link href="/policy" target="_blank">سياسة الحجز والتأجيل والاسترداد</Link> و<Link href="/privacy" target="_blank">سياسة الخصوصية</Link> وأوافق عليهما.
              </span>
            </label>
            {errors.consent && <div className="error-text" id="consent-err">{errors.consent}</div>}
          </div>
          <div className="spread">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(2)} disabled={submitting}>تعديل</button>
            <button type="button" className="btn" onClick={submit} disabled={submitting || !consent} aria-busy={submitting}>
              {submitting ? "جارٍ التحويل إلى صفحة الدفع…" : `الانتقال للدفع الآمن (${props.priceLabel})`}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
