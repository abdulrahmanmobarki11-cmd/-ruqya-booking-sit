import { cookies } from "next/headers";
import QRCode from "qrcode";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { integrationStatus } from "@/lib/env";
import { otpauthUri } from "@/lib/auth/totp";
import { getSetting } from "@/lib/settings";
import { changePasswordAction, confirmTotpAction, disableTotpAction, revokeSessionsAction, saveSystemSettingsAction, startTotpAction } from "./actions";

function Flag({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <span className={`badge ${ok ? "badge-success" : "badge-warning"}`}>{ok ? yes : no}</span>;
}

export default async function Security() {
  const u = await requireUser();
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
        {u.totpEnabled ? (
          <ActionForm action={disableTotpAction} className="row">
            <span className="badge badge-success">مفعّل</span>
            <input name="code" inputMode="numeric" maxLength={6} placeholder="رمز حالي لإلغائه" dir="ltr" style={{ maxWidth: 180 }} />
            <SubmitButton className="btn btn-secondary btn-sm" confirm="إلغاء التحقق الثنائي يضعف حماية الحساب. متابعة؟">إلغاء التحقق الثنائي</SubmitButton>
          </ActionForm>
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
          <ActionForm action={startTotpAction}><p>يُنصح بشدة بتفعيله لكل مستخدمي اللوحة، خصوصًا المدير.</p><SubmitButton>بدء التفعيل</SubmitButton></ActionForm>
        )}
      </section>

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
              <li>الدفع: {st.payment.provider} <Flag ok={st.payment.configured} yes="مهيأ" no="غير مهيأ" /> {st.payment.isTestMode && <span className="badge badge-warning">وضع تجريبي</span>} <Flag ok={st.payment.verified} yes="متحقق منه" no="غير متحقق منه" /></li>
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
    </>
  );
}
