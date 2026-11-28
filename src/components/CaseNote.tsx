import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { saveCaseNoteAction } from "@/app/coordinator/(panel)/bookings/actions";
import { CASE_NOTE_MAX, readCaseNote } from "@/lib/booking/case-note";
import { formatWhenAr } from "@/lib/time";

/** ملاحظة الحالة لهذا المريض في هذه الزيارة (للمنسق فقط، مشفّرة). */
export function CaseNote({ booking, compact = false }: { booking: { id: string; case_note_enc: string | null; case_note_at: Date | null }; compact?: boolean }) {
  const text = readCaseNote(booking.case_note_enc);
  return (
    <details className="case-note" open={!compact || Boolean(text)}>
      <summary className="small">ملاحظة الحالة{text ? "" : " (فارغة)"}</summary>
      <ActionForm action={saveCaseNoteAction}>
        <input type="hidden" name="id" value={booking.id} />
        <label className="visually-hidden" htmlFor={`note-${booking.id}`}>ملاحظة الحالة</label>
        <textarea id={`note-${booking.id}`} name="note" defaultValue={text} maxLength={CASE_NOTE_MAX} rows={compact ? 2 : 4}
          placeholder="اكتب ما يلزم لمعرفة الحالة ومتابعتها (للمنسق فقط)" />
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="small muted">{booking.case_note_at ? `آخر تعديل: ${formatWhenAr(booking.case_note_at)}` : "مشفّرة، ولا يراها العميل."}</span>
          <SubmitButton className="btn btn-secondary btn-sm">حفظ الملاحظة</SubmitButton>
        </div>
      </ActionForm>
    </details>
  );
}
