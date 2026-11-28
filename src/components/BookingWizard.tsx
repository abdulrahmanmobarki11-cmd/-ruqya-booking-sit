"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Prose } from "@/components/Prose";
import { t } from "@/lib/i18n/dict";
import { fmtMonthTitle, type Lang } from "@/lib/i18n/format";

type DayState = "open" | "full" | "vacation" | "past";
interface DayInfo { day: string; state: DayState; available: number; label: string; hijriDay: string }
interface SlotInfo { start: string; label: string; available: boolean }
interface PeriodInfo { key: string; label: string; slots: SlotInfo[] }
export interface NearestInfo { day: string; dayLabel: string; start: string; timeLabel: string; periodLabel: string }
interface CheckResult {
  returning: boolean; gapDays: number; earliestDay: string | null; earliestLabel: string | null;
  preferredPeriod: { key: string; label: string } | null; priceLabel: string; discountLabel: string | null;
  nearest: NearestInfo | null; nearestPreferred: NearestInfo | null;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const latin = (s: string) => s.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)));

function weekdayOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** أيقونة «تفضيل الشيخ» */
function PrefIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: "-3px", flex: "none" }}>
      <path fill="currentColor" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

export function BookingWizard(props: {
  lang: Lang;
  days: DayInfo[]; generalNearest: NearestInfo | null; serviceName: string; priceLabel: string; policyVersion: string;
  attendanceNotes: string; sessionInfo: string; manualPayment: boolean; manualHours: number; holdMinutes: number;
}) {
  const d = t(props.lang);
  const inPeriod = d.inPeriod;
  const [step, setStep] = useState(0);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [day, setDay] = useState<{ day: string; label: string } | null>(null);
  const [periods, setPeriods] = useState<PeriodInfo[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slot, setSlot] = useState<{ start: string; label: string; periodKey?: string } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [age, setAge] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [step]);

  const months = useMemo(() => {
    const groups: { title: string; days: DayInfo[] }[] = [];
    for (const x of props.days) {
      const title = fmtMonthTitle(x.day, props.lang);
      if (!groups.length || groups[groups.length - 1].title !== title) groups.push({ title, days: [] });
      groups[groups.length - 1].days.push(x);
    }
    return groups;
  }, [props.days, props.lang]);

  const tooEarly = (day: string) => Boolean(check?.earliestDay && day < check.earliestDay);
  const pref = check?.preferredPeriod ?? null;

  function clearErr(k: string) {
    setErrors((e) => { if (!(k in e)) return e; const n = { ...e }; delete n[k]; return n; });
  }

  function onNationalId(v: string) {
    const digits = latin(v).replace(/\D/g, "").slice(0, 10);
    if (digits && digits[0] !== "1" && digits[0] !== "2") {
      setErrors((e) => ({ ...e, nationalId: d.eIdStart }));
      return; // لا يُقبل رقم يبدأ بغير 1 أو 2
    }
    clearErr("nationalId");
    setNationalId(digits);
  }

  function validateDetails() {
    const e: Record<string, string> = {};
    if (name.trim().split(/\s+/).filter((w) => w.length >= 2).length < 3) e.name = d.eName;
    if (latin(phone).replace(/[^\d+]/g, "").length < 9) e.phone = d.ePhone;
    const a = Number(latin(age));
    if (age.trim() === "" || !Number.isInteger(a) || a < 0 || a > 120) e.age = d.eAge;
    if (!/^[12]\d{9}$/.test(nationalId)) e.nationalId = d.eId;
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function continueToSlot() {
    if (!validateDetails()) return;
    setChecking(true); setFormError(null);
    try {
      const res = await fetch("/api/patient-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nationalId }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? d.checkError);
      setCheck(j); setSlot(null); setDay(null); setPeriods(null); setShowCalendar(false); setStep(1);
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  function take(n: NearestInfo, periodKey?: string) {
    setDay({ day: n.day, label: n.dayLabel });
    setSlot({ start: n.start, label: n.timeLabel, periodKey });
    setFormError(null);
    setStep(2);
  }

  async function pickDay(x: DayInfo) {
    setDay({ day: x.day, label: x.label }); setSlot(null); setPeriods(null); setFormError(null); setLoadingSlots(true);
    try {
      const res = await fetch(`/api/availability?day=${x.day}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? d.slotsError);
      setPeriods(j.periods ?? []);
    } catch (e) {
      setFormError((e as Error).message);
      setPeriods([]);
    } finally {
      setLoadingSlots(false);
    }
  }

  async function submit() {
    if (!day || !slot) return;
    if (!consent) { setErrors({ consent: d.eConsent }); return; }
    setSubmitting(true); setFormError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: day.day, slotStart: slot.start, name, phone, age: latin(age), nationalId, consent: true, policyVersion: props.policyVersion }),
      });
      const j = await res.json();
      if (!res.ok) {
        if (j.fields) { setErrors(j.fields); if (["name", "phone", "age", "nationalId"].some((k) => j.fields[k])) setStep(0); }
        if (j.code === "slot_unavailable" || j.code === "too_soon") { setSlot(null); setStep(1); setShowCalendar(true); }
        throw new Error(j.error ?? d.genericError);
      }
      window.location.assign(j.redirectUrl);
    } catch (e) {
      setFormError((e as Error).message);
      setSubmitting(false);
    }
  }

  const field = (id: string, label: string, input: React.ReactNode, hint?: string) => (
    <div className="field">
      <label htmlFor={id}>{label} <span aria-hidden="true" style={{ color: "var(--danger)" }}>*</span></label>
      {input}
      {hint && <div className="hint" id={`${id}-hint`}>{hint}</div>}
      {errors[id] && <div className="error-text" id={`${id}-err`} role="alert">{errors[id]}</div>}
    </div>
  );
  const describedBy = (id: string, hint = false) => [hint ? `${id}-hint` : "", errors[id] ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;

  const nearestCard = (n: NearestInfo, title: string, preferred: boolean) => (
    <div className={`nearest${preferred ? " nearest-pref" : ""}`}>
      <div className="small muted">{preferred && <PrefIcon />} {title}</div>
      <div className="nearest-day">{n.dayLabel}</div>
      <div className="nearest-time">{n.timeLabel} <span className="small muted">({n.periodLabel})</span></div>
      <button type="button" className="btn btn-block" onClick={() => take(n, preferred ? pref?.key : undefined)}>{d.bookThis}</button>
    </div>
  );

  return (
    <div className="card">
      <ol className="steps" aria-label={d.stepsLabel}>
        {d.steps.map((l, i) => (
          <li key={l} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : undefined}>{l}</li>
        ))}
      </ol>

      {formError && <div className="alert alert-danger" role="alert">{formError}</div>}

      {step === 0 && (
        <form aria-labelledby="h-details" noValidate onSubmit={(e) => { e.preventDefault(); continueToSlot(); }}>
          <h2 id="h-details" ref={headingRef} tabIndex={-1}>{d.detailsTitle}</h2>
          {props.generalNearest && (
            <p className="small">{d.nearestNow} <strong>{props.generalNearest.dayLabel} — {props.generalNearest.timeLabel}</strong></p>
          )}
          <p className="small muted">{d.allRequired}</p>
          {field("name", d.fName,
            <input id="name" type="text" autoComplete="name" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); clearErr("name"); }}
              aria-invalid={Boolean(errors.name)} aria-describedby={describedBy("name", true)} required />,
            d.fNameHint)}
          {field("phone", d.fPhone,
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="05XXXXXXXX" value={phone} maxLength={20}
              onChange={(e) => { setPhone(e.target.value); clearErr("phone"); }} aria-invalid={Boolean(errors.phone)} aria-describedby={describedBy("phone", true)} required />,
            d.fPhoneHint)}
          {field("age", d.fAge,
            <input id="age" type="text" inputMode="numeric" dir="ltr" value={age} maxLength={3}
              onChange={(e) => { setAge(latin(e.target.value).replace(/\D/g, "").slice(0, 3)); clearErr("age"); }}
              aria-invalid={Boolean(errors.age)} aria-describedby={describedBy("age")} required />)}
          {field("nationalId", d.fId,
            <input id="nationalId" type="text" inputMode="numeric" dir="ltr" autoComplete="off" value={nationalId} maxLength={10}
              onChange={(e) => onNationalId(e.target.value)} aria-invalid={Boolean(errors.nationalId)} aria-describedby={describedBy("nationalId", true)} required />,
            d.fIdHint(nationalId.length))}
          <button type="submit" className="btn btn-block" disabled={checking} aria-busy={checking}>{checking ? d.checking : d.continueToSlot}</button>
        </form>
      )}

      {step === 1 && check && (
        <section aria-labelledby="h-slot">
          <h2 id="h-slot" ref={headingRef} tabIndex={-1}>{d.pickTitle}</h2>
          <p className="small">{d.patient}: <strong>{name}</strong> · <button type="button" className="linklike" onClick={() => setStep(0)}>{d.editDetails}</button></p>

          {check.earliestLabel && (
            <div className="alert alert-info small">{d.gapNote(check.gapDays, check.earliestLabel)}</div>
          )}
          {pref && (
            <div className="alert alert-pref" role="note">
              <PrefIcon /> <strong>{d.prefNote(inPeriod(pref.label))}</strong> {d.prefOptional}
            </div>
          )}

          <div className="stack">
            {pref && check.nearestPreferred && nearestCard(check.nearestPreferred, d.nearestIn(inPeriod(pref.label)), true)}
            {check.nearest && (!check.nearestPreferred || check.nearest.start !== check.nearestPreferred.start) &&
              nearestCard(check.nearest, d.nearest, false)}
            {!check.nearest && <div className="alert alert-info">{d.noSlotsForYou}</div>}
          </div>

          <button type="button" className="btn btn-secondary btn-block" style={{ marginTop: 12 }} aria-expanded={showCalendar}
            onClick={() => setShowCalendar((v) => !v)}>
            {showCalendar ? d.hideOther : d.otherSlot}
          </button>

          {showCalendar && (
            <div style={{ marginTop: 16 }}>
              {months.map((m) => {
                const pad = weekdayOf(m.days[0].day);
                return (
                  <div className="cal-month" key={m.title}>
                    <h3>{m.title}</h3>
                    <div className="cal-grid">
                      {d.weekHead.map((w) => <div className="cal-head" key={w} aria-hidden="true">{w}</div>)}
                      {Array.from({ length: pad }).map((_, i) => <div className="cal-empty" key={`e${i}`} />)}
                      {m.days.map((x) => {
                        const early = tooEarly(x.day);
                        const open = x.state === "open" && !early;
                        const lbl = early && x.state === "open" ? d.notForYou : open ? d.nAvailable(x.available) : d.dayState[x.state];
                        return (
                          <button key={x.day} type="button" className={`cal-day ${early ? "vacation" : x.state}${day?.day === x.day ? " selected" : ""}`}
                            disabled={!open} onClick={() => open && pickDay(x)} aria-label={`${x.label} — ${lbl}`}>
                            <span className="num">{Number(x.day.slice(8))}</span>
                            <span className="hij">{x.hijriDay}</span>
                            <span className="lbl">{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="legend" aria-hidden="true">
                <span className="l-open">{d.legendOpen}</span><span className="l-full">{d.legendFull}</span><span className="l-vac">{d.legendVac}</span>
              </div>

              {day && (
                <div style={{ marginTop: 20 }} aria-live="polite">
                  <h3>{d.slotsOn(day.label)}</h3>
                  {loadingSlots && <p role="status">{d.loadingSlots}</p>}
                  {periods?.map((p) => (
                    <div className="period" key={p.key}>
                      <h3>{p.label} {pref?.key === p.key && <span className="badge badge-pref"><PrefIcon /> {d.prefBadge}</span>}</h3>
                      <div className="slots">
                        {p.slots.map((s) => (
                          <button key={s.start} type="button" className="slot" disabled={!s.available}
                            aria-pressed={slot?.start === s.start} onClick={() => setSlot({ start: s.start, label: s.label, periodKey: p.key })}
                            aria-label={`${s.label}${s.available ? "" : d.unavailable}`}>{s.label}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {periods && periods.length > 0 && periods.every((p) => p.slots.every((s) => !s.available)) && (
                    <div className="alert alert-warning">{d.dayFull}</div>
                  )}
                  <button type="button" className="btn btn-block" disabled={!slot} onClick={() => setStep(2)} style={{ marginTop: 8 }}>{d.continue}</button>
                </div>
              )}
            </div>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>{d.tzNote}</p>
        </section>
      )}

      {step === 2 && day && slot && (
        <section aria-labelledby="h-review">
          <h2 id="h-review" ref={headingRef} tabIndex={-1}>{d.reviewTitle}</h2>
          <table className="summary">
            <tbody>
              <tr><th scope="row">{d.service}</th><td>{props.serviceName}</td></tr>
              <tr><th scope="row">{d.date}</th><td>{day.label}</td></tr>
              <tr><th scope="row">{d.time}</th><td>{slot.label} {d.ksaTime}</td></tr>
              <tr><th scope="row">{d.patient}</th><td>{name}</td></tr>
              <tr><th scope="row">{d.age}</th><td>{age}</td></tr>
              <tr><th scope="row">{d.idLabel}</th><td dir="ltr" style={{ textAlign: "end" }}>{nationalId}</td></tr>
              <tr><th scope="row">{d.phoneWa}</th><td dir="ltr" style={{ textAlign: "end" }}>{phone}</td></tr>
              <tr className="total"><th scope="row">{d.amount}</th><td>{check?.priceLabel ?? props.priceLabel}{check?.discountLabel && <span className="small muted"> {d.afterDiscount(check.discountLabel)}</span>}</td></tr>
            </tbody>
          </table>
          {pref && slot.periodKey && slot.periodKey !== pref.key && (
            <div className="alert alert-pref small"><PrefIcon /> {d.prefReminder(inPeriod(pref.label))}</div>
          )}
          {props.manualPayment ? (
            <div className="alert alert-warning" style={{ marginTop: 16 }}>
              <strong>{d.manualNoticeStrong}</strong> {d.manualNotice(props.manualHours).replace(d.manualNoticeStrong, "").trim()}
            </div>
          ) : (
            <div className="alert alert-info" style={{ marginTop: 16 }}>{d.holdNotice(props.holdMinutes)}</div>
          )}
          {props.sessionInfo && (
            <div className="alert alert-info session-info" role="note" aria-labelledby="h-session">
              <h3 id="h-session">{d.sessionBeforePay}</h3>
              <Prose text={props.sessionInfo} />
            </div>
          )}
          {props.attendanceNotes && <div className="alert alert-info" style={{ whiteSpace: "pre-line" }}><strong>{d.attendance}</strong>{"\n"}{props.attendanceNotes}</div>}
          <div className="field">
            <label className="checkbox">
              <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}); }}
                aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? "consent-err" : undefined} />
              <span>{d.consent[0]}<Link href="/policy#session-terms" target="_blank">{d.consent[1]}</Link>{d.consent[2]}<Link href="/privacy" target="_blank">{d.consent[3]}</Link>{d.consent[4]}</span>
            </label>
            {errors.consent && <div className="error-text" id="consent-err">{errors.consent}</div>}
          </div>
          <div className="spread">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)} disabled={submitting}>{d.changeSlot}</button>
            <button type="button" className="btn" onClick={submit} disabled={submitting || !consent} aria-busy={submitting}>
              {submitting ? d.sending : props.manualPayment ? d.send : d.payOnline}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
