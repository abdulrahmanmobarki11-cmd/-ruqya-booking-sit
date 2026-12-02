import { AssistantChat } from "@/components/AssistantChat";
import { requireUser } from "@/lib/auth/session";
import { aiAvailability, type Proposal } from "@/lib/ai/assistant";
import { daySummary, pendingCounts } from "@/lib/coordinator/stats";
import { addDays, formatDayAr, riyadhDay } from "@/lib/time";
import { askAssistantAction } from "./actions";
import { addImprovementAction } from "../improvements/actions";

async function saveProposal(p: Proposal) {
  "use server";
  const fd = new FormData();
  for (const [k, v] of Object.entries(p)) fd.set(k, String(v));
  fd.set("source", "ai");
  return addImprovementAction(undefined, fd);
}

export default async function AssistantPage() {
  const user = await requireUser("assistant.use");
  const avail = await aiAvailability();
  const today = riyadhDay();
  const [t, tm, pend] = await Promise.all([daySummary(today), daySummary(addDays(today, 1)), pendingCounts()]);

  return (
    <>
      <h1>المساعد الذكي</h1>
      <section className="card">
        <h2>الملخص اليومي (يُحسب مباشرة من البيانات، دون ذكاء اصطناعي)</h2>
        <ul>
          <li>اليوم ({formatDayAr(today)}): {t.isOpen ? `${t.booked} محجوز، ${t.available} متاح من ${t.capacity}` : t.vacation ? `إجازة: ${t.vacation}` : "غير مفتوح للحجز"}</li>
          <li>غدًا ({formatDayAr(tm.day)}): {tm.isOpen ? `${tm.booked} محجوز، ${tm.available} متاح من ${tm.capacity}` : tm.vacation ? `إجازة: ${tm.vacation}` : "غير مفتوح للحجز"}</li>
          <li>طلبات تأجيل/استرداد بانتظار القرار: {pend.requests} · حجوزات تحتاج مراجعة: {pend.needsReview} · حجوزات مؤقتة: {pend.pendingPayment}</li>
          {[...t.warnings, ...tm.warnings].slice(0, 3).map((w) => <li key={w}>{w}</li>)}
        </ul>
      </section>
      <section className="card">
        <h2>اسأل المساعد</h2>
        <div className="alert alert-info small">
          مساعد إداري فقط: لا يقدّم تشخيصًا أو فتاوى أو وعودًا علاجية، ولا ينفّذ أي إجراء (لا حجز ولا إلغاء ولا استرداد ولا تغيير إعدادات).
          يطّلع على مؤشرات مجمّعة فقط دون أسماء أو أرقام جوال، وحسب صلاحياتك. الإجابات التقديرية والاقتراحات موسومة بذلك.
          {avail.available && ` النموذج: ${avail.model}. الإنفاق هذا الشهر: ${avail.spent.toFixed(2)} من ${avail.budget} دولار (تقدير).`}
        </div>
        {!avail.available ? <div className="alert alert-warning">{avail.reason}</div> : (
          <AssistantChat ask={askAssistantAction} saveProposal={saveProposal} canSave={user.permissions.has("improvements.manage")}
            suggestions={["كم حجزًا لدينا غدًا؟", "ما الأيام الممتلئة هذا الأسبوع؟", "كم طلب تأجيل يحتاج مراجعة؟", "لخّص أداء هذا الشهر", "اكتب مسودة إعلان إجازة"]} />
        )}
      </section>
    </>
  );
}
