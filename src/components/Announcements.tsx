import { getVisibleAnnouncements } from "@/lib/booking/availability";
import { formatDayAr } from "@/lib/time";

export async function Announcements() {
  const items = await getVisibleAnnouncements();
  if (!items.length) return null;
  return (
    <>
      {items.map((a) => (
        <section key={a.id} className="alert alert-warning announcement" role="status">
          <h3>{a.title}</h3>
          <p style={{ whiteSpace: "pre-line", marginBottom: 6 }}>{a.body}</p>
          {a.vacationEnd && (
            <p style={{ margin: 0 }}>
              {a.vacationStart && <>الإجازة من {formatDayAr(a.vacationStart)} إلى {formatDayAr(a.vacationEnd)}. </>}
              {a.returnDay ? <strong>أول يوم عمل متاح للحجز: {formatDayAr(a.returnDay)}.</strong> : <strong>سيُعلن عن موعد استئناف العمل.</strong>}
            </p>
          )}
        </section>
      ))}
    </>
  );
}
