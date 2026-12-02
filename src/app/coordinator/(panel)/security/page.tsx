import { cookies } from "next/headers";
import QRCode from "qrcode";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { integrationStatus } from "@/lib/env";
import { otpauthUri } from "@/lib/auth/totp";
import { getSetting } from "@/lib/settings";
import { changePasswordAction, confirmTotpAction, disableTotpAction, dismissRecoveryCodesAction, regenerateRecoveryAction, revokeSessionsAction, saveSystemSettingsAction, startTotpAction } from "./actions";
import { mfaRequired } from "@/lib/auth/session";
import { remainingRecoveryCodes } from "@/lib/auth/recovery";

function Flag({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <span className={`badge ${ok ? "badge-success" : "badge-warning"}`}>{ok ? yes : no}</span>;
}

/** رموز الاستعادة المعروضة مرة واحدة (من ملف تعريف مشفّر قصير العمر) لصاحب الحساب فقط. */
function readShownCodes(raw: string | undefined, userId: string): string[] | null {
  if (!raw) return null;
  try { const v = JSON.parse(decrypt(raw)); return v.u === userId && v.e > Date.now() && Array.isArray(v.c) ? v.c : null; } catch { return null; }
}

export default async function Security() {
  const u = await requireUser(undefined, { allowMfaSetup: true });
  const mustEnroll = !u.totpEnabled && mfaRequired();
  const remaining = u.totpEnabled ? await remainingRecoveryCodes(u.id) : 0;
  const shownCodes = readShownCodes((await cookies()).get("ruqya_rc_show")?.value, u.id);
  const st = integrationStatus();
  let pendingSecret: string | null = null;
  const c = (await cookies()).get("ruqya_totp_setup")?.value;
  if (c) { try { const [uid, s] = decrypt(c).split(":"); if (uid === u.id) pendingSecret = s; } catch { /* ignore */ } }
  const qr = pendingSecret ? await QRCode.toString(otpauthUri(pendingSecret, u.email), { type: "svg", margin: 1, width: 200 }) : null;
  const [ai, privacy] = await Promise.all([getSetting("ai"), getSetting("privacy")]);
  const canSystem = u.permissions.has("security.manage");

  return (
    <>
      <h1>الأمان والتكاملات</h1>
      <section className="card">
        <h2>التحقق الثنائي (TOTP)</h2>
        {shownCodes && (
          <div className="alert alert-warning" role="alert" id="recovery-codes">
            <strong>رموز الاستعادة — احفظها الآن في مكان آمن.</strong> لن تظهر مرة أخرى. كل رمز يُستخدم مرة واحدة بدل رمز التطبيق إن فقدت جوالك.
            <ol dir="ltr" style={{ fontFamily: "ui-monospace, monospace", fontSize: "1.05rem", columns: 2, margin: "10px 0" }}>
              {shownCodes.map((c) => <li key={c}>{c}</li>)}
            </ol>
            <ActionForm action={dismissRecoveryCodesAction}><SubmitButton className="btn btn-sm">حفظتها — إخفاء الرموز</SubmitButton></ActionForm>
          </div>
        )}
        {mustEnroll && <div className="alert alert-warning" role="alert"><strong>التحقق الثنائي إلزامي لحسابات المنسقين.</strong> فعّله الآن للوصول إلى اللوحة وبيانات المرضى.</div>}
        {u.totpEnabled ? (
          <div className="stack">
            <p style={{ margin: 0 }}><span className="badge badge-success">مفعّل</span> رموز الاستعادة المتبقية: <strong>{remaining}</strong>{remaining <= 2 && <span className="small muted"> — أنشئ رموزًا جديدة</span>}</p>
            <ActionForm action={regenerateRecoveryAction} className="row">
              <input name="code" inputMode="numeric" maxLength={6} placeholder="رمز التطبيق الحالي" dir="ltr" aria-label="رمز التطبيق الحالي" style={{ maxWidth: 200 }} required />
              <SubmitButton className="btn btn-secondary btn-sm">إنشاء رموز استعادة جديدة</SubmitButton>
            </ActionForm>
            {!mfaRequired() && (
              <ActionForm action={disableTotpAction} className="row">
                <input name="code" inputMode="numeric" maxLength={6} placeholder="رمز حالي لإلغائه" dir="ltr" aria-label="رمز حالي لإلغاء التحقق" style={{ maxWidth: 200 }} />
                <SubmitButton className="btn btn-secondary btn-sm" confirm="إلغاء التحقق الثنائي يضعف حماية الحساب. متابعة؟">إلغاء التحقق الثنائي</SubmitButton>
              </ActionForm>
            )}
          </div>
        ) : pendingSecret && qr ? (
          <div className="grid-2">
            <div style={{ background: "#fff", padding: 8, borderRadius: 8, width: 216 }} dangerouslySetInnerHTML={{ __html: qr }} aria-label="رمز QR لتطبيق المصادقة" />
            <div>
              <p className="small">أو أدخل المفتاح يدويًا: <code dir="ltr" style={{ wordBreak: "break-all" }}>{pendingSecret}</code></p>
              <ActionForm action={confirmTotpAction}>
                <div className="field"><label htmlFor="code">الرمز من التطبيق</label><input id="code" name="code" inputMode="numeric" maxLength={6} dir="ltr" required /></div>
                <SubmitButton>تأكيد التفعيل</SubmitButton>
              </ActionForm>
            </div>
          </div>
        ) : (
          <ActionForm action={startTotpAction}><p>استخدم تطبيق مصادقة على جوالك (مثل Google Authenticator أو Microsoft Authenticator). بعد التفعيل تحصل على رموز استعادة لمرة واحدة.</p><SubmitButton>بدء التفعيل</SubmitButton></ActionForm>
        )}
      </section>
      {mustEnroll ? null : <>

      <section className="card">
        <h2>تغيير كلمة المرور</h2>
        <ActionForm action={changePasswordAction}>
          <div className="filters">
            <div className="field"><label htmlFor="current">الحالية</label><input id="current" name="current" type="password" autoComplete="current-password" required /></div>
            <div className="field"><label htmlFor="next">الجديدة (12 حرفًا على الأقل، حروف وأرقام)</label><input id="next" name="next" type="password" autoComplete="new-password" minLength={12} required /></div>
          </div>
          <SubmitButton>تغيير</SubmitButton>
        </ActionForm>
        <ActionForm action={revokeSessionsAction}><SubmitButton className="btn btn-secondary btn-sm">إنهاء جلساتي الأخرى</SubmitButton></ActionForm>
      </section>

      {canSystem && (
        <>
          <section className="card">
            <h2>حالة التكاملات</h2>
            <p className="small muted">الأسرار والمفاتيح تُضبط متغيرات بيئة لدى الاستضافة فقط، ولا تُعرض أو تُحفظ في اللوحة أو قاعدة البيانات.</p>
            <ul>
              <li>الدفع الحالي: تحويل بنكي يراجعه المنسق <span className="badge badge-success">يعمل</span></li>
              <li>بوابة الدفع الإلكتروني: {st.payment.provider === "mock" || !st.payment.configured
                ? <span className="badge badge-warning">غير مربوطة{st.payment.provider === "mock" ? " (مزوّد تجريبي للتطوير فقط)" : ""}</span>
                : <>{st.payment.provider} <span className="badge badge-success">مهيأة</span> {st.payment.isTestMode && <span className="badge badge-warning">وضع تجريبي</span>} <Flag ok={st.payment.verified} yes="متحقق منها" no="غير متحقق منها" /></>}</li>
              <li>واتساب: <Flag ok={st.whatsapp.configured} yes="مفعّل" no="غير مفعّل — الإرسال اليدوي فقط" /></li>
              <li>الذكاء الاصطناعي: {st.ai.provider} <Flag ok={st.ai.configured} yes="مهيأ" no="غير مهيأ" /></li>
              <li>مفتاح التشفير: <Flag ok={st.encryptionKey} yes="مضبوط" no="غير مضبوط" /> · سر المهام الدورية: <Flag ok={st.cronSecret} yes="مضبوط" no="غير مضبوط" /></li>
            </ul>
          </section>
          <section className="card">
            <h2>إعدادات المساعد والخصوصية</h2>
            <ActionForm action={saveSystemSettingsAction}>
              <label className="checkbox"><input type="checkbox" name="aiEnabled" value="1" defaultChecked={ai.enabled} /> تفعيل المساعد الذكي (يتطلب مفتاحًا وحد إنفاق)</label>
              <div className="field" style={{ marginTop: 10 }}><label>حد الإنفاق الشهري بالدولار (فارغ = القيمة من متغير البيئة)</label><input name="aiBudget" type="number" step="0.5" min="0" defaultValue={ai.monthlyBudgetUsd ?? ""} /></div>
              <label className="checkbox"><input type="checkbox" name="storeAttachments" value="1" defaultChecked={privacy.storeRequestAttachments} /> السماح بحفظ صور رسائل التأكيد المرفقة بالطلبات</label>
              <div className="filters" style={{ marginTop: 10 }}>
                <div className="field"><label>مدة الاحتفاظ بالمرفقات (يوم)</label><input name="attachmentRetentionDays" type="number" min={1} max={365} defaultValue={privacy.attachmentRetentionDays} /></div>
                <div className="field"><label>إخفاء هوية العملاء بعد (يوم من الموعد، 0 = معطّل)</label><input name="anonymizeAfterDays" type="number" min={0} defaultValue={privacy.anonymizeAfterDays} /></div>
              </div>
              <p className="small muted">مدد الاحتفاظ تحتاج مراجعة نظامية (السجلات المالية قد يلزم الاحتفاظ بها مدة محددة).</p>
              <SubmitButton>حفظ</SubmitButton>
            </ActionForm>
          </section>
        </>
      )}
    </>}
    </>
  );
}
