import "./load-env";
import crypto from "node:crypto";
import { db, closeDb } from "../src/lib/db";
import { blindIndex, encrypt } from "../src/lib/crypto";
import { DEFAULT_SCHEDULE } from "../src/lib/schedule/defaults";
import { generateDaySchedule } from "../src/lib/schedule/generate";
import { addDays, riyadhDay, riyadhToDate, weekday } from "../src/lib/time";

/**
 * بيانات تجريبية للتطوير فقط — كل الحجوزات موسومة is_demo=true وأسماؤها «عميل تجريبي».
 * لا تشغّله على قاعدة بيانات الإنتاج. يرفض العمل إن كان NODE_ENV=production.
 */
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("لا تُشغَّل البيانات التجريبية في الإنتاج");
  const today = riyadhDay();
  const days: string[] = [];
  for (let i = 0, d = today; days.length < 6 && i < 21; i++, d = addDays(d, 1)) if (DEFAULT_SCHEDULE.workWeekdays.includes(weekday(d))) days.push(d);
  await db.insertInto("open_days").values(days.map((day) => ({ day, note: "تجريبي" }))).onConflict((oc) => oc.column("day").doNothing()).execute();
  console.log("فُتحت الأيام:", days.join(", "));

  let n = 0;
  for (const [idx, day] of days.slice(0, 3).entries()) {
    const slots = generateDaySchedule(day, DEFAULT_SCHEDULE).slots.slice(0, 6 - idx * 2);
    for (const [j, s] of slots.entries()) {
      const ref = `RQ-DEMO-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const start = riyadhToDate(day, s.start), end = riyadhToDate(day, s.end);
      if (start < new Date()) continue;
      try {
        const b = await db.insertInto("bookings").values({
          reference: ref, access_token_hash: crypto.randomBytes(16).toString("hex"), customer_name: `عميل تجريبي ${++n} اختبار`,
          patient_age: 20 + n, national_id_enc: encrypt(`10000000${String(n).padStart(2, "0")}`), national_id_hash: blindIndex(`10000000${String(n).padStart(2, "0")}`),
          customer_phone: `9665000000${String(n).padStart(2, "0")}`, day, slot_start: start, slot_end: end, period_key: s.periodKey,
          price_halalas: 15000, status: j === 1 ? "reschedule_requested" : "confirmed", payment_status: "paid", terms_version: "1",
          consent_at: new Date(), confirmed_at: new Date(), is_demo: true,
        }).returning("id").executeTakeFirstOrThrow();
        await db.insertInto("payments").values({ booking_id: b.id, provider: "mock", provider_ref: `demo_${ref}`, amount_halalas: 15000, status: "paid", method: "mock" }).execute();
        await db.insertInto("booking_events").values({ booking_id: b.id, type: "demo_seed", actor_type: "system", note: "بيانات تجريبية" }).execute();
        if (j === 1) {
          await db.insertInto("customer_requests").values({ booking_id: b.id, type: "reschedule", received_at: new Date(), timing: day > today ? "on_time" : "late", customer_note: "طلب تجريبي" }).execute();
        }
      } catch (e) { if ((e as { code?: string }).code !== "23P01") throw e; }
    }
  }
  await db.insertInto("announcements").values({
    title: "إعلان تجريبي", body: "هذا إعلان تجريبي لأغراض التطوير.", is_visible: false, hide_mode: "manual",
  }).execute();
  console.log(`أُضيف ${n} حجزًا تجريبيًا (is_demo=true).`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
