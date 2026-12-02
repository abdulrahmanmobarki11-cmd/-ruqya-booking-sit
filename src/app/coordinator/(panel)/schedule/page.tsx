import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth/session";
import { bankConfigured, getSetting, listSettingVersions } from "@/lib/settings";
import { PRAYER_LABELS, type Anchor, type PeriodConfig } from "@/lib/schedule/types";
import { formatDateTimeAr, formatSar, WEEKDAYS_AR } from "@/lib/time";
import { describeSupportHours, NON_BOOKING_WEEKDAYS, SUPPORT_RULE_SLOTS } from "@/lib/support-hours";
import { restoreVersionAction, saveBookingSettingsAction, saveBankAction, saveContactAction, saveScheduleAction, saveSupportHoursAction } from "./actions";

const EDGE_AR = { adhan: "وقت الأذان", blockStart: "بداية حجب الصلاة", blockEnd: "نهاية حجب الصلاة (بعد الصلاة)" };

function AnchorFields({ prefix, a, title }: { prefix: string; a: Anchor; title: string }) {
  return (
    <fieldset className="card" style={{ padding: 12, marginBottom: 8 }}>
      <legend className="small"><strong>{title}</strong></legend>
      <div className="filters">
        <div className="field"><label>النوع</label>
          <select name={`${prefix}_type`} defaultValue={a.type}><option value="fixed">وقت ثابت</option><option value="prayer">مرتبط بصلاة</option></select></div>
        <div className="field"><label>الوقت الثابت (HH:MM)</label><input name={`${prefix}_time`} defaultValue={a.type === "fixed" ? a.time : ""} dir="ltr" placeholder="16:40" /></div>
        <div className="field"><label>الصلاة</label>
          <select name={`${prefix}_prayer`} defaultValue={a.type === "prayer" ? a.prayer : "maghrib"}>
            {(["asr", "maghrib", "isha"] as const).map((p) => <option key={p} value={p}>{PRAYER_LABELS[p]}</option>)}</select></div>
        <div className="field"><label>نقطة الارتباط</label>
          <select name={`${prefix}_edge`} defaultValue={a.type === "prayer" ? a.edge : "blockEnd"}>
            {Object.entries(EDGE_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label>إزاحة (دقائق، +/-)</label><input type="number" name={`${prefix}_offset`} defaultValue={a.type === "prayer" ? a.offsetMinutes : 0} /></div>
        <div className="field"><label>لا يكون قبل (HH:MM، اختياري)</label><input name={`${prefix}_notBefore`} defaultValue={a.type === "prayer" ? a.notBefore ?? "" : ""} dir="ltr" placeholder="18:10" /></div>
      </div>
    </fieldset>
  );
}

function PeriodFields({ p, i }: { p: PeriodConfig; i: number }) {
  return (
    <details className="card" open={i < 3}>
      <summary>{p.label || "فترة جديدة"} {p.key && `— ${p.capacity} حالة`}</summary>
      <div className="filters">
        <div className="field"><label>المفتاح (إنجليزي)</label><input name={`p${i}_key`} defaultValue={p.key} dir="ltr" /></div>
        <div className="field"><label>الاسم الظاهر</label><input name={`p${i}_label`} defaultValue={p.label} /></div>
        <div className="field"><label>عدد الحالات</label><input type="number" min={0} name={`p${i}_capacity`} defaultValue={p.capacity} /></div>
        {p.key && <div className="field"><label className="checkbox"><input type="checkbox" name={`p${i}_delete`} value="1" /> حذف هذه الفترة</label></div>}
      </div>
      <AnchorFields prefix={`p${i}_start`} a={p.start} title="بداية الفترة" />
      <AnchorFields prefix={`p${i}_end`} a={p.end} title="نهاية الفترة (حد أقصى)" />
    </details>
  );
}

export default async function SchedulePage() {
  await requireUser("schedule.manage");
  const [cfg, booking, contact, bank, versions] = await Promise.all([
    getSetting("schedule"), getSetting("booking"), getSetting("contact"), getSetting("bank"), listSettingVersions("schedule", 15),
  ]);
  const bookingVersions = await listSettingVersions("booking", 10);
  const periods = [...cfg.periods, { key: "", label: "", capacity: 0, start: { type: "fixed", time: "" }, end: { type: "fixed", time: "" } } as PeriodConfig];

  return (
    <>
      <h1>إعدادات الجدول والسعر</h1>
      <div className="alert alert-info small">
        <strong>كيف تُحسب المواعيد:</strong> لكل فترة بداية ونهاية (وقت ثابت أو مرتبط بصلاة). تُوضع المواعيد متتالية من بداية الفترة، ويُتخطى أي موعد يتقاطع مع
        «حجب الصلاة» (من قبل الأذان بالدقائق المحددة إلى ما بعده). لا يُعرض أي موعد خارج نافذة العمل. مواقيت الصلاة تُحسب بطريقة أم القرى لكل تاريخ.
        عبارة «فترة العصر» لا تعني تلقائيًا قبل الصلاة أو بعدها: حدّد ذلك بنفسك ببداية الفترة ونهايتها.
      </div>

      <section className="card">
        <h2>الجدول</h2>
        <ActionForm action={saveScheduleAction}>
          <h3>المدينة</h3>
          <div className="filters">
            <div className="field"><label>المدينة</label><input name="cityName" defaultValue={cfg.city.name} /></div>
            <div className="field"><label>خط العرض</label><input name="lat" type="number" step="0.0001" defaultValue={cfg.city.latitude} dir="ltr" /></div>
            <div className="field"><label>خط الطول</label><input name="lng" type="number" step="0.0001" defaultValue={cfg.city.longitude} dir="ltr" /></div>
          </div>
          <h3>أيام وساعات العمل</h3>
          <div className="row" style={{ marginBottom: 12 }}>
            {WEEKDAYS_AR.map((w, i) => NON_BOOKING_WEEKDAYS.includes(i) ? null : <label key={w} className="checkbox"><input type="checkbox" name="weekday" value={i} defaultChecked={cfg.workWeekdays.includes(i)} /> {w}</label>)}
          </div>
          <div className="filters">
            <div className="field"><label>بداية العمل</label><input name="windowStart" defaultValue={cfg.windowStart} dir="ltr" /></div>
            <div className="field"><label>نهاية العمل</label><input name="windowEnd" defaultValue={cfg.windowEnd} dir="ltr" /></div>
            <div className="field"><label>مدة الجلسة (دقيقة)</label><input name="slotMinutes" type="number" defaultValue={cfg.slotMinutes} /></div>
            <div className="field"><label>الحد اليومي</label><input name="dailyLimit" type="number" defaultValue={cfg.dailyLimit} /></div>
            <div className="field"><label>أقل مدة قبل الموعد للحجز (دقيقة)</label><input name="minLead" type="number" defaultValue={cfg.minLeadMinutes} /></div>
          </div>
          <label className="checkbox"><input type="checkbox" name="confirmLimit" value="1" /> أؤكد تغيير الحد اليومي (مطلوب فقط عند تغييره)</label>

          <h3 style={{ marginTop: 16 }}>حجب أوقات الصلاة (بالدقائق)</h3>
          <div className="filters">
            {(["asr", "maghrib", "isha"] as const).map((p) => (
              <div key={p} className="field"><label>{PRAYER_LABELS[p]}: قبل / بعد الأذان</label>
                <div className="row"><input name={`${p}_before`} type="number" min={0} defaultValue={cfg.prayerBlocks[p].before} style={{ width: 80 }} aria-label="قبل" />
                  <input name={`${p}_after`} type="number" min={0} defaultValue={cfg.prayerBlocks[p].after} style={{ width: 80 }} aria-label="بعد" /></div></div>
            ))}
            <div className="field"><label>إضافة للعشاء في رمضان</label><input name="ramadanExtra" type="number" defaultValue={cfg.ramadanIshaExtraMinutes} /></div>
          </div>

          <h3>جدول ليالي رمضان</h3>
          <div className="alert alert-info small">
            في ليالي رمضان تُستبدل الفترات المعتادة بفترة واحدة: من بعد العشاء والتراويح حتى وقت النهاية بعد منتصف الليل.
            الموعد يُنسب لتاريخ المساء (مثلًا موعد 1:30 ليلًا يظهر ضمن يوم المساء السابق). تُحدَّد الليالي بتقويم أم القرى
            (ليلة رمضان تبدأ مساء اليوم السابق للأول من رمضان)، ويمكن تحديدها يدويًا إن اختلف الإعلان الرسمي.
          </div>
          <label className="checkbox"><input type="checkbox" name="ramadanEnabled" value="1" defaultChecked={cfg.ramadan.enabled} /> تفعيل جدول رمضان</label>
          <div className="filters" style={{ marginTop: 10 }}>
            <div className="field"><label>اسم الفترة</label><input name="ramadanLabel" defaultValue={cfg.ramadan.label} /></div>
            <div className="field"><label>البداية: بعد أذان العشاء بـ (دقيقة) — تشمل العشاء والتراويح</label><input name="ramadanStartAfterIsha" type="number" min={0} max={240} defaultValue={cfg.ramadan.startAfterIshaMinutes} /></div>
            <div className="field"><label>النهاية (ليلًا، HH:MM)</label><input name="ramadanEnd" defaultValue={cfg.ramadan.endTime} dir="ltr" /></div>
            <div className="field"><label>عدد الحالات في الليلة</label><input name="ramadanCapacity" type="number" min={1} defaultValue={cfg.ramadan.capacity} /></div>
            <div className="field"><label>أول ليلة (اختياري)</label><input name="ramadanFirstNight" type="date" defaultValue={cfg.ramadan.firstNight ?? ""} /></div>
            <div className="field"><label>آخر ليلة (اختياري)</label><input name="ramadanLastNight" type="date" defaultValue={cfg.ramadan.lastNight ?? ""} /></div>
          </div>

          <h3>الفترات</h3>
          <input type="hidden" name="periodCount" value={periods.length} />
          {periods.map((p, i) => <PeriodFields key={i} p={p} i={i} />)}

          <div className="field"><label htmlFor="breaks">استراحات ثابتة (سطر لكل استراحة: 20:00-20:15 وصف)</label>
            <textarea id="breaks" name="breaks" dir="ltr" defaultValue={cfg.breaks.map((b) => `${b.start}-${b.end} ${b.label}`).join("\n")} style={{ minHeight: 70 }} /></div>
          <div className="field"><label>ملاحظة على التعديل (اختياري)</label><input name="note" maxLength={200} /></div>
          <div className="row">
            <button className="btn btn-secondary" name="mode" value="preview">معاينة الأثر دون حفظ</button>
            <button className="btn" name="mode" value="save">حفظ الإعدادات</button>
          </div>
          <p className="small muted">عند الحفظ: تُعاد حسابات المواعيد غير المحجوزة فقط. الحجوزات المؤكدة لا تُنقل، ويُعلَّم المتعارض منها «يحتاج مراجعة».</p>
        </ActionForm>
      </section>

      <section className="card">
        <h2>السعر وإعدادات الحجز</h2>
        <ActionForm action={saveBookingSettingsAction}>
          <div className="filters">
            <div className="field"><label>سعر الجلسة (ريال)</label><input name="price" type="number" step="0.01" defaultValue={booking.priceHalalas / 100} /></div>
            <div className="field"><label>طريقة الدفع</label>
              <select name="paymentMode" defaultValue={booking.paymentMode}>
                <option value="manual_transfer">تحويل بنكي يتابعه المنسق</option>
                <option value="online">بوابة دفع إلكترونية (بعد ربطها)</option>
              </select></div>
            <div className="field"><label>أقل فاصل بين زيارات المريض (يوم)</label><input name="minGapDays" type="number" min={1} max={365} defaultValue={booking.minGapDays} /></div>
            <div className="field"><label>الفاصل لمن له خصم (يوم)</label><input name="discountGapDays" type="number" min={1} max={365} defaultValue={booking.discountGapDays} /></div>
            <div className="field"><label>مهلة السداد بالتحويل (ساعة)</label><input name="manualPaymentHours" type="number" min={1} max={72} defaultValue={booking.manualPaymentHours} /></div>
            <div className="field"><label>مهلة الحجز المؤقت للدفع الإلكتروني (دقيقة)</label><input name="holdMinutes" type="number" defaultValue={booking.holdMinutes} /></div>
            <div className="field"><label>أيام التقويم المعروضة للعميل</label><input name="calendarDays" type="number" defaultValue={booking.calendarDays} /></div>
            <div className="field"><label>التذكير قبل الموعد (ساعة)</label><input name="reminderHours" type="number" defaultValue={booking.reminderHoursBefore} /></div>
            <div className="field"><label>أقصى عدد مرضى في الطلب الواحد (مواعيد متتالية بتحويل واحد)</label><input name="maxPatients" type="number" min={1} max={10} defaultValue={booking.maxPatientsPerBooking} /></div>
            <div className="field"><label>أقصى حجم لملف إيصال التحويل (ميجابايت)</label><input name="receiptMaxMb" type="number" min={1} max={20} defaultValue={booking.receiptMaxMb} /></div>
          </div>
          <label className="checkbox"><input type="checkbox" name="autoCancelUnpaid" value="1" defaultChecked={booking.autoCancelUnpaid} /> إلغاء آلي للحجوزات غير المسددة بعد انتهاء المهلة (إن لم يُفعَّل: يقرر المنسق بنفسه)</label>
          <label className="checkbox"><input type="checkbox" name="confirmPrice" value="1" /> أؤكد تغيير السعر (مطلوب فقط عند تغييره)</label>
          <div className="field" style={{ marginTop: 10 }}><label>ملاحظة</label><input name="note" maxLength={200} /></div>
          <SubmitButton>حفظ</SubmitButton>
        </ActionForm>
        <p className="small muted">السعر الحالي: {formatSar(booking.priceHalalas)}.</p>
      </section>

      <section className="card">
        <h2>بيانات التواصل</h2>
        <ActionForm action={saveContactAction}>
          <div className="filters">
            <div className="field"><label>رقم واتساب المنسق (لزر التواصل وخدمة العملاء)</label><input name="coordinatorWhatsapp" defaultValue={contact.coordinatorWhatsapp} dir="ltr" placeholder="05XXXXXXXX" /></div>
            <div className="field"><label>رقم يظهر للعملاء (اختياري)</label><input name="displayPhone" defaultValue={contact.displayPhone} dir="ltr" /></div>
            <div className="field"><label>بريد التواصل (اختياري)</label><input name="email" type="email" defaultValue={contact.email} dir="ltr" /></div>
          </div>
          <div className="field"><label htmlFor="mapUrl">رابط موقع الرقية على الخريطة (يظهر للعميل وفي رسائل التأكيد والتذكير)</label>
            <input id="mapUrl" name="mapUrl" defaultValue={contact.mapUrl} dir="ltr" placeholder="https://maps.app.goo.gl/..." /></div>
          <SubmitButton>حفظ</SubmitButton>
        </ActionForm>
      </section>

      <section className="card" id="bank">
        <h2>الحساب البنكي لاستلام التحويلات</h2>
        {!bankConfigured(bank) && <div className="alert alert-warning">لم يُضبط الحساب البنكي بعد: لا تظهر بيانات التحويل للعميل، ولا يمكن التحقق آليًا من الحساب في الإيصالات.</div>}
        <p className="small muted">يظهر في رسالة الدفع الموحدة وفي صفحة طلب العميل مع صورة الباركود، ويُستخدم للتحقق المبدئي من أن الإيصال حُوِّل إلى هذا الحساب نفسه.</p>
        <ActionForm action={saveBankAction}>
          <div className="filters">
            <div className="field"><label htmlFor="bankName">البنك</label><input id="bankName" name="bankName" defaultValue={bank.bankName} placeholder="بنك الراجحي" /></div>
            <div className="field"><label htmlFor="accountName">اسم المستفيد (صاحب الحساب)</label><input id="accountName" name="accountName" defaultValue={bank.accountName} /></div>
          </div>
          <div className="filters">
            <div className="field"><label htmlFor="accountNumber">رقم الحساب</label><input id="accountNumber" name="accountNumber" defaultValue={bank.accountNumber} dir="ltr" inputMode="numeric" /></div>
            <div className="field"><label htmlFor="iban">رقم الآيبان</label><input id="iban" name="iban" defaultValue={bank.iban} dir="ltr" placeholder="SA…" /></div>
          </div>
          <div className="field"><label htmlFor="instructionsAr">تعليمات التحويل للعميل (عربي)</label>
            <div className="hint">تظهر للعميل بعد إنشاء الحجز. المتغيرات: {"{reference}"} رقم الحجز، {"{amount}"} المبلغ، {"{deadline}"} آخر وقت للسداد، {"{service}"} الخدمة.</div>
            <textarea id="instructionsAr" name="instructionsAr" defaultValue={bank.instructionsAr} style={{ minHeight: 80 }} /></div>
          <div className="field" dir="ltr" lang="en"><label htmlFor="instructionsEn">Transfer instructions (English)</label>
            <textarea id="instructionsEn" name="instructionsEn" defaultValue={bank.instructionsEn} style={{ minHeight: 80 }} /></div>
          <div className="field">
            <label htmlFor="qr">صورة باركود الحساب (PNG أو JPEG، حتى 400 كيلوبايت)</label>
            {bank.qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- صورة مضمّنة من الإعدادات
              <img src={bank.qrDataUrl} alt="باركود الحساب الحالي" style={{ width: 140, height: 140, display: "block", margin: "6px 0", background: "#fff" }} />
            )}
            <input id="qr" name="qr" type="file" accept="image/png,image/jpeg" />
            {bank.qrDataUrl && <label className="checkbox"><input type="checkbox" name="removeQr" value="1" /> حذف الصورة الحالية</label>}
          </div>
          <SubmitButton>حفظ الحساب البنكي</SubmitButton>
        </ActionForm>
      </section>

      <section className="card" id="support-hours">
        <h2>ساعات خدمة العملاء على واتساب</h2>
        <p className="small muted">للرد على استفسارات العملاء فقط، وتظهر في الصفحة الرئيسية وصفحة التواصل. <strong>منفصلة عن جدول جلسات الرقية</strong>: تعديلها لا يفتح أيامًا ولا يغيّر المواعيد. يوم السبت لا يُفتح للحجوزات حتى لو أُضيف هنا للرد على الاستفسارات.</p>
        <ActionForm action={saveSupportHoursAction}>
          {Array.from({ length: SUPPORT_RULE_SLOTS }, (_, i) => {
            const r = contact.supportHours?.[i];
            return (
              <fieldset key={i} className="card" style={{ marginBottom: 10 }}>
                <legend>السطر {i + 1}{i > 0 && " (اختياري)"}</legend>
                <div className="row">
                  {WEEKDAYS_AR.map((w, wd) => <label key={w} className="checkbox"><input type="checkbox" name={`sh${i}_day`} value={wd} defaultChecked={r?.days.includes(wd)} /> {w}</label>)}
                </div>
                <div className="filters">
                  <div className="field"><label htmlFor={`sh${i}_from`}>من</label><input id={`sh${i}_from`} name={`sh${i}_from`} type="time" defaultValue={r?.from ?? ""} dir="ltr" /></div>
                  <div className="field"><label htmlFor={`sh${i}_to`}>إلى</label><input id={`sh${i}_to`} name={`sh${i}_to`} type="time" defaultValue={r?.to ?? ""} dir="ltr" /></div>
                </div>
              </fieldset>
            );
          })}
          <p className="small muted">لحذف سطر: ألغِ اختيار أيامه وامسح وقتيه.</p>
          <SubmitButton>حفظ ساعات خدمة العملاء</SubmitButton>
        </ActionForm>
        <p className="small" style={{ marginBottom: 0 }}>المعروض للعميل الآن: {describeSupportHours(contact.supportHours ?? [], "ar").join(" — ") || "لا شيء"}</p>
      </section>

      <section className="card">
        <h2>سجل نسخ الإعدادات</h2>
        <h3>الجدول</h3>
        <VersionList versions={versions} />
        <h3>السعر والحجز</h3>
        <VersionList versions={bookingVersions} />
      </section>
    </>
  );
}

function VersionList({ versions }: { versions: { id: string; changed_at: Date; changed_by_name: string | null; note: string | null }[] }) {
  if (!versions.length) return <p className="muted small">لا توجد نسخ محفوظة بعد (الإعداد الافتراضي مستخدم).</p>;
  return (
    <div className="table-wrap"><table className="data"><thead><tr><th>التاريخ</th><th>بواسطة</th><th>ملاحظة</th><th></th></tr></thead><tbody>
      {versions.map((v, i) => (
        <tr key={v.id}>
          <td>{formatDateTimeAr(v.changed_at)}</td><td>{v.changed_by_name ?? "—"}</td><td className="wrap">{v.note ?? ""}</td>
          <td>{i === 0 ? <span className="badge badge-success">الحالية</span> : (
            <ActionForm action={restoreVersionAction}><input type="hidden" name="versionId" value={v.id} /><SubmitButton className="btn btn-secondary btn-sm" confirm="استعادة هذه النسخة؟">استعادة</SubmitButton></ActionForm>
          )}</td>
        </tr>
      ))}
    </tbody></table></div>
  );
}
