import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULE } from "@/lib/schedule/defaults";
import { generateDaySchedule, isRamadanScheduleDay, validateScheduleConfig } from "@/lib/schedule/generate";
import { prayerTimesFor } from "@/lib/schedule/prayer";
import { formatHHMM, riyadhToDate, riyadhMinutes, riyadhDay } from "@/lib/time";

const cfg = DEFAULT_SCHEDULE;

describe("مواقيت أم القرى لجدة", () => {
  it("تختلف حسب التاريخ وتقع في نطاق معقول", () => {
    const winter = prayerTimesFor("2026-12-20", cfg.city.latitude, cfg.city.longitude, 30).times;
    const summer = prayerTimesFor("2026-06-21", cfg.city.latitude, cfg.city.longitude, 30).times;
    expect(summer.maghrib).toBeGreaterThan(winter.maghrib + 60);
    expect(formatHHMM(winter.maghrib)).toMatch(/^17:[34]\d$/);
    expect(summer.isha - summer.maghrib).toBe(90);
  });
  it("العشاء في رمضان بعد المغرب بـ 120 دقيقة", () => {
    const r = prayerTimesFor("2027-02-20", cfg.city.latitude, cfg.city.longitude, 30);
    expect(r.isRamadan).toBe(true);
    expect(r.times.isha - r.times.maghrib).toBe(120);
  });
});

describe("توليد المواعيد", () => {
  const days = ["2026-11-29", "2026-12-20", "2027-03-15", "2027-06-20", "2027-09-05"];
  for (const day of days) {
    it(`لا تتداخل ولا تتقاطع مع الصلاة ولا تخرج عن النافذة — ${day}`, () => {
      const s = generateDaySchedule(day, cfg);
      expect(s.slots.length).toBeLessThanOrEqual(26);
      for (const [i, slot] of s.slots.entries()) {
        expect(slot.end - slot.start).toBe(10);
        expect(slot.start).toBeGreaterThanOrEqual(16 * 60 + 40);
        expect(slot.end).toBeLessThanOrEqual(23 * 60 + 59);
        for (const b of s.blocks) expect(slot.start < b.end && slot.end > b.start).toBe(false);
        if (i > 0) expect(slot.start).toBeGreaterThanOrEqual(s.slots[i - 1].end);
      }
      for (const p of cfg.periods) expect(s.slots.filter((x) => x.periodKey === p.key).length).toBeLessThanOrEqual(p.capacity);
      if (s.slots.length < 26) expect(s.warnings.length).toBeGreaterThan(0);
    });
  }
  it("تنبيه عند تعذّر توفير العدد (إن قُصِّرت نهاية العمل)", () => {
    const short = { ...cfg, windowEnd: "22:30" };
    const s = generateDaySchedule("2027-06-20", short);
    expect(s.periods.find((p) => p.key === "isha")!.generated).toBeLessThan(15);
    expect(s.warnings.join(" ")).toContain("بعد العشاء");
  });
  it("العدد 5 + 6 + 15 = 26 يكتمل كل أيام السنة (عدا رمضان)", () => {
    let d = "2026-11-29";
    for (let i = 0; i < 365; i++) {
      const s = generateDaySchedule(d, cfg);
      if (!s.ramadanSchedule) expect([d, s.periods.map((p) => p.generated).join("/")]).toEqual([d, "5/6/15"]);
      const [y, m, dd] = d.split("-").map(Number);
      d = new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
    }
  });
  it("التوزيع 5 + 6 + 15، وأول حالة عصر 4:40 وفي المغرب 6:10 وبعد العشاء 8:10", () => {
    expect(cfg.periods.map((p) => p.capacity)).toEqual([5, 6, 15]);
    const s = generateDaySchedule("2026-12-20", cfg);
    const first = (k: string) => s.slots.find((x) => x.periodKey === k)!.start;
    expect(first("asr")).toBe(16 * 60 + 40);
    expect(s.slots.filter((x) => x.periodKey === "asr").length).toBe(5);
    expect(first("maghrib")).toBe(18 * 60 + 10);
    expect(first("isha")).toBe(20 * 60 + 10);
    expect(s.slots.filter((x) => x.periodKey === "isha").length).toBe(15);
    expect(s.warnings).toEqual([]);
  });
  it("حين يتأخر المغرب لا تبدأ الفترة قبل انتهاء الصلاة", () => {
    const s = generateDaySchedule("2027-06-20", cfg);
    const m = s.slots.find((x) => x.periodKey === "maghrib")!.start;
    expect(m).toBeGreaterThanOrEqual(s.prayers.maghrib + cfg.prayerBlocks.maghrib.after);
  });
  it("الاستراحة تُستبعد", () => {
    const withBreak = { ...cfg, breaks: [{ start: "20:00", end: "20:30", label: "استراحة" }] };
    const s = generateDaySchedule("2026-12-20", withBreak);
    for (const slot of s.slots) expect(slot.start < 20 * 60 + 30 && slot.end > 20 * 60).toBe(false);
  });
  it("التحقق يمنع مجموع سعات لا يساوي الحد اليومي", () => {
    expect(validateScheduleConfig(cfg)).toEqual([]);
    const bad = { ...cfg, periods: cfg.periods.map((p, i) => (i === 0 ? { ...p, capacity: 7 } : p)) };
    expect(validateScheduleConfig(bad).join(" ")).toContain("مجموع");
  });
});

describe("الوقت بتوقيت الرياض", () => {
  it("تحويل ذهابًا وإيابًا", () => {
    const d = riyadhToDate("2026-12-06", 16 * 60 + 50);
    expect(d.toISOString()).toBe("2026-12-06T13:50:00.000Z");
    expect(riyadhMinutes(d)).toBe(16 * 60 + 50);
    expect(riyadhDay(new Date("2026-12-06T21:30:00Z"))).toBe("2026-12-07");
  });
});

describe("جدول رمضان: من بعد التراويح حتى 2 ليلًا", () => {
  it("أول ليلة تراويح مساء اليوم السابق لـ 1 رمضان، وتنتهي ليلة آخر يوم", () => {
    expect(isRamadanScheduleDay("2027-02-06", cfg)).toBe(false);
    expect(isRamadanScheduleDay("2027-02-07", cfg)).toBe(true);
    expect(isRamadanScheduleDay("2027-03-07", cfg)).toBe(true);
    expect(isRamadanScheduleDay("2027-03-08", cfg)).toBe(false);
  });
  it("فترة واحدة تبدأ بعد العشاء + التراويح وتنتهي عند 2:00 ليلًا", () => {
    const s = generateDaySchedule("2027-02-20", cfg);
    expect(s.ramadanSchedule).toBe(true);
    expect(s.periods.map((p) => p.key)).toEqual(["ramadan"]);
    expect(s.slots[0].start).toBe(s.prayers.isha + cfg.ramadan.startAfterIshaMinutes);
    expect(s.slots.at(-1)!.end).toBeLessThanOrEqual(24 * 60 + 120);
    expect(s.slots.at(-1)!.start).toBeGreaterThan(24 * 60); // مواعيد بعد منتصف الليل منسوبة لنفس الليلة
    expect(riyadhToDate("2027-02-20", s.slots.at(-1)!.start).toISOString().slice(0, 10)).toBe("2027-02-20"); // 01:xx الرياض = 22:xx UTC
    if (s.slots.length < 26) expect(s.warnings.length).toBeGreaterThan(0);
  });
  it("التحديد اليدوي لليالي رمضان يتقدّم على التقويم", () => {
    const manual = { ...cfg, ramadan: { ...cfg.ramadan, firstNight: "2027-02-08", lastNight: "2027-03-08" } };
    expect(isRamadanScheduleDay("2027-02-07", manual)).toBe(false);
    expect(isRamadanScheduleDay("2027-03-08", manual)).toBe(true);
  });
  it("تعطيل جدول رمضان يعيد الفترات المعتادة", () => {
    const off = { ...cfg, ramadan: { ...cfg.ramadan, enabled: false } };
    expect(generateDaySchedule("2027-02-20", off).periods.map((p) => p.key)).toEqual(["asr", "maghrib", "isha"]);
  });
  it("التحقق يرفض نهاية نهارية أو سعة أكبر من الحد اليومي", () => {
    expect(validateScheduleConfig({ ...cfg, ramadan: { ...cfg.ramadan, endTime: "15:00" } }).length).toBeGreaterThan(0);
    expect(validateScheduleConfig({ ...cfg, ramadan: { ...cfg.ramadan, capacity: 30 } }).length).toBeGreaterThan(0);
  });
});

describe("ملخص المواقيت الأسبوعي", () => {
  it("يرصد تغيّر الأذان وبداية الفترات بين أسبوعين", async () => {
    const { buildWeek, diffWeeks, weekStartOf } = await import("@/lib/schedule/weekly");
    const ws = weekStartOf("2027-01-20");
    expect(new Date(ws + "T00:00:00Z").getUTCDay()).toBe(0);
    const prevWs = new Date(Date.parse(ws + "T00:00:00Z") - 7 * 864e5).toISOString().slice(0, 10);
    const d = diffWeeks(ws, buildWeek(ws, cfg), buildWeek(prevWs, cfg));
    expect(d.days.map((x) => new Date(x.day + "T00:00:00Z").getUTCDay())).toEqual([0, 1, 2, 3]);
    expect(d.hasChanges).toBe(true); // المغرب يتأخر أسبوعيًا في يناير
    expect(d.summary).toContain("أذان المغرب");
    expect(d.summary).toContain("أول حالة في فترة المغرب");
  });
  it("لا تغيير عند مقارنة أسبوع بنفسه", async () => {
    const { buildWeek, diffWeeks } = await import("@/lib/schedule/weekly");
    const w = buildWeek("2027-01-17", cfg);
    const d = diffWeeks("2027-01-17", w, w);
    expect(d.hasChanges).toBe(false);
    expect(d.summary).toContain("لا تغيير");
  });
  it("يُعلن بداية جدول رمضان", async () => {
    const { buildWeek, diffWeeks } = await import("@/lib/schedule/weekly");
    const d = diffWeeks("2027-02-07", buildWeek("2027-02-07", cfg), buildWeek("2027-01-31", cfg));
    expect(d.summary).toContain("يبدأ جدول رمضان");
  });
});
