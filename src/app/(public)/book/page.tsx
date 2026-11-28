import type { Metadata } from "next";
import { Announcements } from "@/components/Announcements";
import { BookingWizard } from "@/components/BookingWizard";
import { getCalendar } from "@/lib/booking/availability";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatHijriShortAr, formatSar, formatTimeAr } from "@/lib/time";

export const metadata: Metadata = { title: "حجز موعد" };

export default async function BookPage() {
  const [{ days, nearest }, booking, content] = await Promise.all([getCalendar(), getSetting("booking"), getSetting("content")]);
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <h1>حجز موعد</h1>
      <Announcements />
      <BookingWizard
        days={days.map((d) => ({ ...d, label: formatDayAr(d.day), hijriDay: formatHijriShortAr(d.day).split(" ")[0] }))}
        generalNearest={nearest ? { ...nearest, dayLabel: formatDayAr(nearest.day), timeLabel: formatTimeAr(new Date(nearest.start)) } : null}
        serviceName={content.serviceName}
        priceLabel={formatSar(booking.priceHalalas)}
        policyVersion={content.policyVersion}
        attendanceNotes={content.attendanceNotes}
        manualPayment={booking.paymentMode !== "online"}
        manualHours={booking.manualPaymentHours}
        holdMinutes={booking.holdMinutes}
      />
    </div>
  );
}
