import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PatientTags } from "@/components/PatientTags";
import { LangBadge } from "@/components/LangBadge";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { STAGE_AR } from "@/lib/booking/visit";
import { waLink } from "@/lib/notifications/templates";
import { patientSummaries } from "@/lib/patients/summary";
import { getSetting } from "@/lib/settings";
import { addDays, formatDayAr, formatTimeAr, isValidDay, riyadhDay } from "@/lib/time";
import { stageAction } from "./actions";
import { CaseNote } from "@/components/CaseNote";

function StageBtn({ id, stage, label, cls = "btn btn-sm" }: { id: string; stage: string; label: string; cls?: string }) {
  return (
    <ActionForm action={stageAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="stage" value={stage} />
      <SubmitButton className={cls}>{label}</SubmitButton>
    </ActionForm>
  );
}

export default async function Today({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireUser("bookings.view");
  const sp = await searchParams;
  const day = sp.date && isValidDay(sp.date) ? sp.date : riyadhDay();
  const rows = await db.selectFrom("bookings").selectAll()
    .where("day", "=", day).where("status", "in", ["confirmed", "completed", "no_show", "pending_payment", "reschedule_requested", "refund_requested"])
    .orderBy("slot_start").execute();
  const [map, schedule] = await Promise.all([patientSummaries(rows.map((r) => r.patient_id ?? "")), getSetting("schedule")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));
  // من حضروا ضمن طلب واحد (نفس رقم الجوال، مواعيد متتالية)
  const groupSize = new Map<string, number>();
  for (const r of rows) if (r.group_id) groupSize.set(r.group_id, (groupSize.get(r.group_id) ?? 0) + 1);

  const paid = rows.filter((r) => ["confirmed", "completed", "no_show"].includes(r.status));
  const withSheikh = paid.filter((r) => r.visit_stage === "sheikh");
  const inHall = paid.filter((r) => r.visit_stage === "hall");
  const inCar = paid.filter((r) => r.visit_stage === "car");
  const notArrived = paid.filter((r) => r.status === "confirmed" && !r.visit_stage);
  const done = paid.filter((r) => r.status === "completed");
  const absent = paid.filter((r) => r.status === "no_show");
  // التالي للدخول إلى الصالة: أول من ينتظر (في سيارته أو لم يصل) حسب وقت موعده — يُستدعى عندما تفرغ الصالة
  const nextUp = [...inCar, ...notArrived].sort((a, b) => a.slot_start.getTime() - b.slot_start.getTime())[0];

  return (
    <>
      <AutoRefresh seconds={30} />
      <div className="spread">
        <h1>مواعيد اليوم</h1>
        <div className="row no-print">
          <Link className="btn btn-secondary btn-sm" href={`/coordinator/today?date=${addDays(day, -1)}`}>اليوم السابق</Link>
          <Link className="btn btn-secondary btn-sm" href={`/coordinator/today?date=${addDays(day, 1)}`}>اليوم التالي</Link>
          <Link className="btn btn-secondary btn-sm" href={`/coordinator/print/day?date=${day}`}>طباعة الكشف</Link>
        </div>
      </div>
      <p className="muted">{formatDayAr(day)}</p>

      <div className="q-summary">
        <div className="stat"><div className="v">{paid.length}</div><div className="k">مواعيد مؤكدة</div></div>
        <div className="stat"><div className="v">{done.length}</div><div className="k">حضروا وانتهوا</div></div>
        <div className="stat"><div className="v">{inCar.length + inHall.length + withSheikh.length}</div><div className="k">موجودون الآن</div></div>
        <div className="stat"><div className="v">{notArrived.length}</div><div className="k">لم يصلوا بعد</div></div>
        <div className="stat"><div className="v">{absent.length}</div><div className="k">غائبون</div></div>
      </div>

      <section className="card">
        <h2>تنظيم الدخول</h2>
        <p className="small muted">واحد عند الشيخ، وواحد ينتظر في الصالة، والباقون في سياراتهم حتى يُتصل بهم.</p>
        <ul>
          <li><strong>عند الشيخ:</strong> {withSheikh.map((r) => r.customer_name).join("، ") || "لا أحد"}</li>
          <li><strong>في الصالة:</strong> {inHall.map((r) => r.customer_name).join("، ") || "فارغة"}{inHall.length > 1 && <span className="badge badge-warning"> أكثر من واحد</span>}</li>
          <li><strong>في السيارات:</strong> {inCar.map((r) => r.customer_name).join("، ") || "لا أحد"}</li>
        </ul>
        {nextUp && (
          <div className="alert alert-info">
            <strong>التالي:</strong> {nextUp.customer_name} — موعده {formatTimeAr(nextUp.slot_start)}{nextUp.visit_stage === "car" ? " (ينتظر في سيارته)" : " (لم يُسجَّل وصوله)"}.
            {inHall.length === 0 ? " الصالة فارغة: اتصل به ليدخل." : " اتصل به حين تفرغ الصالة."}
            <div className="row" style={{ marginTop: 8 }}>
              <a className="btn btn-sm" href={`tel:+${nextUp.customer_phone}`} dir="ltr">اتصال {nextUp.customer_phone}</a>
              <a className="btn btn-wa btn-sm" href={waLink(nextUp.customer_phone, `السلام عليكم ${nextUp.customer_name}، تفضّل بالدخول إلى الصالة الآن.`)} target="_blank" rel="noopener noreferrer">رسالة واتساب: تفضّل بالدخول</a>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <h2>كشف الحضور والغياب</h2>
        {rows.length === 0 && <p className="muted">لا توجد مواعيد في هذا اليوم.</p>}
        <div className="queue">
          {rows.map((r) => {
            const s = r.patient_id ? map.get(r.patient_id) : undefined;
            const unpaid = !["confirmed", "completed", "no_show"].includes(r.status);
            const cls = r.status === "no_show" ? "absent" : r.visit_stage ? `stage-${r.visit_stage}` : "";
            return (
              <div key={r.id} className={`q-item ${cls}`}>
                <div className="q-head">
                  <div className="row" style={{ gap: 12 }}>
                    <span className="q-time">{formatTimeAr(r.slot_start)}</span>
                    <span><Link href={`/coordinator/bookings/${r.id}`}>{r.customer_name}</Link> <span className="small muted">({r.patient_age ?? "—"} سنة)</span></span>
                  </div>
                  <span className={`badge ${r.status === "completed" ? "badge-success" : r.status === "no_show" ? "badge-danger" : unpaid ? "badge-warning" : r.visit_stage ? "badge-info" : ""}`}>
                    {r.status === "completed" ? "حضر" : r.status === "no_show" ? "غائب" : unpaid ? "غير مؤكد / غير مدفوع" : r.visit_stage ? STAGE_AR[r.visit_stage] : "لم يصل"}
                  </span>
                </div>
                <div style={{ marginTop: 4 }}>
                  <PatientTags s={s} periodLabels={labels} /> <LangBadge lang={r.lang} />
                  {r.group_id && (groupSize.get(r.group_id) ?? 0) > 1 && <span className="badge badge-info"> ضمن طلب {groupSize.get(r.group_id)} مرضى</span>}
                </div>
                {!unpaid && (
                  <div className="q-actions no-print">
                    {r.status === "confirmed" && !r.visit_stage && <><StageBtn id={r.id} stage="car" label="وصل — في السيارة" /><StageBtn id={r.id} stage="hall" label="دخل الصالة" cls="btn btn-secondary btn-sm" /></>}
                    {r.visit_stage === "car" && r.status === "confirmed" && <StageBtn id={r.id} stage="hall" label="دخل الصالة" />}
                    {r.visit_stage === "hall" && r.status === "confirmed" && <StageBtn id={r.id} stage="sheikh" label="دخل عند الشيخ" />}
                    {r.visit_stage === "sheikh" && r.status === "confirmed" && <StageBtn id={r.id} stage="done" label="انتهى وخرج" />}
                    {r.status === "confirmed" && <StageBtn id={r.id} stage="absent" label="غائب" cls="btn btn-secondary btn-sm" />}
                    {(r.visit_stage || r.status !== "confirmed") && <StageBtn id={r.id} stage="reset" label="تراجع" cls="btn btn-secondary btn-sm" />}
                    <a className="btn btn-secondary btn-sm" href={`tel:+${r.customer_phone}`}>اتصال</a>
                  </div>
                )}
                {!unpaid && <div className="no-print"><CaseNote booking={r} compact /></div>}
                {unpaid && <p className="small" style={{ margin: "6px 0 0" }}><Link href={`/coordinator/bookings/${r.id}`}>هذا الموعد لم يُؤكَّد دفعه بعد</Link></p>}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
