import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth/session";
import { getSetting, listSettingVersions } from "@/lib/settings";
import { formatDateTimeAr } from "@/lib/time";
import { publishAction, restoreContentAction, saveDraftAction } from "./actions";

export default async function ContentPage() {
  const user = await requireUser("content.edit");
  const [draft, live, versions] = await Promise.all([getSetting("content_draft"), getSetting("content"), listSettingVersions("content", 15)]);
  const dirty = JSON.stringify({ ...draft, policyVersion: "" }) !== JSON.stringify({ ...live, policyVersion: "" });
  return (
    <>
      <h1>محتوى الموقع</h1>
      <div className="alert alert-warning">
        <strong>ملاحظة نظامية:</strong> الصياغة النهائية لسياسة الحجز والإلغاء والاسترداد وسياسة الخصوصية تحتاج مراجعة نظامية (من مختص في الأنظمة السعودية، ومنها نظام حماية البيانات الشخصية وأنظمة التجارة الإلكترونية وحماية المستهلك) قبل الإطلاق. النصوص الحالية مسودة أولية.
      </div>
      {dirty && <div className="alert alert-info">توجد تغييرات في المسودة لم تُنشر بعد.</div>}
      <section className="card">
        <h2>تعديل المسودة</h2>
        <ActionForm action={saveDraftAction}>
          <div className="field"><label htmlFor="serviceName">اسم الخدمة الظاهر</label><input id="serviceName" name="serviceName" defaultValue={draft.serviceName} /></div>
          <div className="field"><label htmlFor="intro">النص التعريفي</label><textarea id="intro" name="intro" defaultValue={draft.intro} /></div>
          <div className="field"><label htmlFor="aboutSheikh">عن الشيخ علاء المباركي (الرئيسية وتفاصيل الخدمة)</label><div className="hint">بلا مؤهلات أو وعود بنتائج لم يقرّها صاحب الخدمة.</div><textarea id="aboutSheikh" name="aboutSheikh" defaultValue={draft.aboutSheikh} /></div>
          <div className="field"><label htmlFor="ruqyahMethod">منهج الرقية الشرعية</label><textarea id="ruqyahMethod" name="ruqyahMethod" defaultValue={draft.ruqyahMethod} /></div>
          <div className="field"><label htmlFor="sessionInfo">طبيعة الجلسة (من شروط الحجز)</label><div className="hint">تظهر في تفاصيل الخدمة، وأعلى سياسة الحجز، وقبل إرسال طلب الحجز والدفع. سطر لكل نقطة يبدأ بـ«- ». اكتب {"{price}"} ليظهر سعر الجلسة الحالي. تغييرها يرفع إصدار السياسة عند النشر.</div><textarea id="sessionInfo" name="sessionInfo" defaultValue={draft.sessionInfo} style={{ minHeight: 200 }} /></div>
          <div className="field"><label htmlFor="faq">الأسئلة الشائعة</label><div className="hint">كل سؤال في سطر يبدأ بـ«## » ثم الجواب في السطر التالي. {"{price}"} = سعر الجلسة.</div><textarea id="faq" name="faq" defaultValue={draft.faq} style={{ minHeight: 260 }} /></div>
          <div className="field"><label htmlFor="howItWorks">طريقة الحجز</label><textarea id="howItWorks" name="howItWorks" defaultValue={draft.howItWorks} /></div>
          <div className="field"><label htmlFor="policy">سياسة الحجز والتأجيل والاسترداد</label><div className="hint">استخدم «## » للعناوين و«- » للقوائم.</div><textarea id="policy" name="policy" defaultValue={draft.policy} style={{ minHeight: 260 }} /></div>
          <div className="field"><label htmlFor="privacy">سياسة الخصوصية</label><textarea id="privacy" name="privacy" defaultValue={draft.privacy} style={{ minHeight: 220 }} /></div>
          <div className="field"><label htmlFor="attendanceNotes">تعليمات الحضور (تظهر للعميل وفي رسالة التأكيد)</label><textarea id="attendanceNotes" name="attendanceNotes" defaultValue={draft.attendanceNotes} /></div>
          <div className="field"><label htmlFor="contactText">نص صفحة التواصل</label><textarea id="contactText" name="contactText" defaultValue={draft.contactText} /></div>
          <details className="card" open>
            <summary>النسخة الإنجليزية لصفحة العميل</summary>
            <div dir="ltr" lang="en">
              <div className="field"><label htmlFor="serviceNameEn">Service name</label><input id="serviceNameEn" name="serviceNameEn" defaultValue={draft.serviceNameEn} /></div>
              <div className="field"><label htmlFor="introEn">Introduction</label><textarea id="introEn" name="introEn" defaultValue={draft.introEn} /></div>
              <div className="field"><label htmlFor="aboutSheikhEn">About Sheikh Alaa Al-Mubaraki</label><textarea id="aboutSheikhEn" name="aboutSheikhEn" defaultValue={draft.aboutSheikhEn} /></div>
              <div className="field"><label htmlFor="ruqyahMethodEn">Our Ruqyah method</label><textarea id="ruqyahMethodEn" name="ruqyahMethodEn" defaultValue={draft.ruqyahMethodEn} /></div>
              <div className="field"><label htmlFor="sessionInfoEn">About the session (booking terms)</label><textarea id="sessionInfoEn" name="sessionInfoEn" defaultValue={draft.sessionInfoEn} style={{ minHeight: 200 }} /></div>
              <div className="field"><label htmlFor="faqEn">FAQ</label><textarea id="faqEn" name="faqEn" defaultValue={draft.faqEn} style={{ minHeight: 260 }} /></div>
              <div className="field"><label htmlFor="howItWorksEn">How booking works</label><textarea id="howItWorksEn" name="howItWorksEn" defaultValue={draft.howItWorksEn} /></div>
              <div className="field"><label htmlFor="policyEn">Booking, rescheduling and refund policy</label><textarea id="policyEn" name="policyEn" defaultValue={draft.policyEn} style={{ minHeight: 240 }} /></div>
              <div className="field"><label htmlFor="privacyEn">Privacy policy</label><textarea id="privacyEn" name="privacyEn" defaultValue={draft.privacyEn} style={{ minHeight: 200 }} /></div>
              <div className="field"><label htmlFor="attendanceNotesEn">Attendance instructions</label><textarea id="attendanceNotesEn" name="attendanceNotesEn" defaultValue={draft.attendanceNotesEn} /></div>
              <div className="field"><label htmlFor="contactTextEn">Contact page text</label><textarea id="contactTextEn" name="contactTextEn" defaultValue={draft.contactTextEn} /></div>
            </div>
          </details>
          <SubmitButton>حفظ المسودة</SubmitButton>
        </ActionForm>
      </section>
      <section className="card">
        <h2>المعاينة والنشر</h2>
        <p className="small muted">للمعاينة بالإنجليزية: افتح المعاينة ثم بدّل اللغة من زر «English» أعلى الصفحة.</p>
        <div className="row">
          <a className="btn btn-secondary btn-sm" href="/?preview=draft" target="_blank">معاينة الرئيسية</a>
          <a className="btn btn-secondary btn-sm" href="/service?preview=draft" target="_blank">معاينة تفاصيل الخدمة</a>
          <a className="btn btn-secondary btn-sm" href="/policy?preview=draft" target="_blank">معاينة السياسة</a>
          <a className="btn btn-secondary btn-sm" href="/privacy?preview=draft" target="_blank">معاينة الخصوصية</a>
          <a className="btn btn-secondary btn-sm" href="/contact?preview=draft" target="_blank">معاينة التواصل</a>
        </div>
        {user.permissions.has("content.publish") ? (
          <ActionForm action={publishAction}>
            <label className="checkbox" style={{ marginTop: 12 }}><input type="checkbox" name="reviewed" value="1" /> عاينت المسودة وأوافق على نشرها</label>
            <SubmitButton confirm="نشر المسودة للعامة؟">نشر</SubmitButton>
          </ActionForm>
        ) : <p className="small muted">النشر يتطلب صلاحية «نشر المحتوى» (المنسق).</p>}
        <p className="small muted">إصدار السياسة المنشور: {live.policyVersion}. يزيد تلقائيًا عند نشر تغيير في السياسات.</p>
      </section>
      <section className="card">
        <h2>سجل النشر</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>التاريخ</th><th>بواسطة</th><th>ملاحظة</th><th></th></tr></thead><tbody>
          {versions.map((v) => (
            <tr key={v.id}><td>{formatDateTimeAr(v.changed_at)}</td><td>{v.changed_by_name ?? "—"}</td><td>{v.note}</td>
              <td><ActionForm action={restoreContentAction}><input type="hidden" name="versionId" value={v.id} /><SubmitButton className="btn btn-secondary btn-sm">استعادة إلى المسودة</SubmitButton></ActionForm></td></tr>
          ))}
          {versions.length === 0 && <tr><td colSpan={4} className="muted">لم يُنشر شيء بعد (المحتوى الافتراضي مستخدم).</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}
