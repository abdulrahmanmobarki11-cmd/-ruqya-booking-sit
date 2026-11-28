import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULE } from "@/lib/schedule/defaults";
import { generateDaySchedule, validateScheduleConfig } from "@/lib/schedule/generate";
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
        expect(slot.start).toBeGreaterThanOrEqual(16 * 60 + 50);
        expect(slot.end).toBeLessThanOrEqual(22 * 60 + 30);
        for (const b of s.blocks) expect(slot.start < b.end && slot.end > b.start).toBe(false);
        if (i > 0) expect(slot.start).toBeGreaterThanOrEqual(s.slots[i - 1].end);
      }
      for (const p of cfg.periods) expect(s.slots.filter((x) => x.periodKey === p.key).length).toBeLessThanOrEqual(p.capacity);
      if (s.slots.length < 26) expect(s.warnings.length).toBeGreaterThan(0);
    });
  }
  it("تنبيه عند تعذّر توفير العدد (الصيف: العشاء متأخر)", () => {
    const s = generateDaySchedule("2027-06-20", cfg);
    expect(s.periods.find((p) => p.key === "isha")!.generated).toBeLessThan(15);
    expect(s.warnings.join(" ")).toContain("بعد العشاء");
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
