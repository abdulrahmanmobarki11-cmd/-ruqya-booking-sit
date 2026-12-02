import type { PatientSummary } from "@/lib/patients/summary";

/** علامات توضيحية بجانب اسم المريض في صفحات المنسق. */
export function PatientTags({ s, periodLabels }: { s?: PatientSummary; periodLabels?: Record<string, string> }) {
  if (!s) return null;
  const p = s.patient;
  return (
    <span className="tags">
      {s.visits === 0 ? <span className="tag tag-new">عميل جديد</span> : <span className="tag">زار {s.visits} {s.visits === 1 ? "مرة" : "مرات"}</span>}
      {p.preferred_period && <span className="tag tag-pref">★ يفضّل الشيخ {periodLabels?.[p.preferred_period] ?? p.preferred_period}</span>}
      {p.discount_halalas > 0 && <span className="tag tag-disc">خصم {p.discount_halalas / 100} ريال · كل {s.gapDays} يومًا</span>}
      {p.min_gap_days && <span className="tag tag-exc">استثناء: {p.min_gap_days === 1 ? "أيام متتالية" : p.min_gap_days === 7 ? "كل أسبوع" : `كل ${p.min_gap_days} أيام`}</span>}
      {p.allow_once && <span className="tag tag-exc">مسموح بحجز استثنائي مرة</span>}
      {s.noShows > 0 && <span className="tag">غاب {s.noShows}</span>}
    </span>
  );
}
