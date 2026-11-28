import type { Metadata } from "next";
import { Announcements } from "@/components/Announcements";
import { BookingWizard } from "@/components/BookingWizard";
import { getCalendar } from "@/lib/booking/availability";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatSar } from "@/lib/time";

export const metadata: Metadata = { title: "حجز موعد" };

export default async function BookPage() {
  const [{ today, days }, booking, content] = await Promise.all([getCalendar(), getSetting("booking"), getSetting("content")]);
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <h1>حجز موعد</h1>
      <Announcements />
      <BookingWizard
        today={today}
        days={days.map((d) => ({ ...d, label: formatDayAr(d.day) }))}
        serviceName={content.serviceName}
        priceLabel={formatSar(booking.priceHalalas)}
        holdMinutes={booking.holdMinutes}
        policyVersion={content.policyVersion}
      />
    </div>
  );
}
