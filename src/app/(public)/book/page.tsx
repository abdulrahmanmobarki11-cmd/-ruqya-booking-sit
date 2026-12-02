import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { Announcements } from "@/components/Announcements";
import { BookingWizard } from "@/components/BookingWizard";
import { BookingClosed } from "@/components/BookingClosed";
import { bookingOpen } from "@/lib/readiness";
import { getCalendar } from "@/lib/booking/availability";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { fmtDay, fmtHijriDayNum, fmtSar, fmtTime, periodLabel } from "@/lib/i18n/format";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/book", await getLang());
}

export default async function BookPage() {
  const lang = await getLang();
  if (!(await bookingOpen())) {
    return (
      <div className="narrow" style={{ margin: "0 auto" }}>
        <h1>{t(lang).bookTitle}</h1>
        <BookingClosed lang={lang} whatsapp={(await getSetting("contact")).coordinatorWhatsapp} />
      </div>
    );
  }
  const [{ days, nearest }, booking, raw, schedule] = await Promise.all([getCalendar(), getSetting("booking"), getSetting("content"), getSetting("schedule")]);
  const content = contentFor(raw, lang, fmtSar(booking.priceHalalas, lang));
  const pLabel = (key: string, ar: string) => periodLabel(key, schedule.periods.find((p) => p.key === key)?.label ?? ar, lang);
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <h1>{t(lang).bookTitle}</h1>
      <Announcements lang={lang} />
      <BookingWizard
        lang={lang}
        days={days.map((d) => ({ ...d, label: fmtDay(d.day, lang), hijriDay: fmtHijriDayNum(d.day, lang) }))}
        generalNearest={nearest ? { ...nearest, dayLabel: fmtDay(nearest.day, lang), timeLabel: fmtTime(new Date(nearest.start), lang), periodLabel: pLabel("", nearest.periodLabel) } : null}
        serviceName={content.serviceName}
        priceLabel={fmtSar(booking.priceHalalas, lang)}
        policyVersion={content.policyVersion}
        attendanceNotes={content.attendanceNotes}
        sessionInfo={content.sessionInfo}
        manualPayment={booking.paymentMode !== "online"}
        manualHours={booking.manualPaymentHours}
        holdMinutes={booking.holdMinutes}
        maxPatients={booking.paymentMode === "online" ? 1 : booking.maxPatientsPerBooking}
      />
    </div>
  );
}
