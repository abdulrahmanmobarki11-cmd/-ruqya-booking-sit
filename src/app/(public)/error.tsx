"use client";

/**
 * عند تعذّر تحميل الصفحة (مثل انقطاع قاعدة البيانات) تظهر رسالة تعريفية بسيطة بدل خطأ تقني،
 * بلا تفاصيل داخلية ولا بيانات.
 */
export default function PublicError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card narrow" style={{ margin: "0 auto" }} role="alert">
      <h1>الرقية الشرعية — الشيخ علاء المباركي</h1>
      <p>الموقع قيد التجهيز حاليًا، والحجز عبر الموقع غير متاح مؤقتًا. يرجى المحاولة لاحقًا.</p>
      <p lang="en" dir="ltr">The site is being prepared and online booking is temporarily unavailable. Please try again later.</p>
      <button type="button" className="btn btn-secondary" onClick={() => reset()}>إعادة المحاولة / Retry</button>
    </div>
  );
}
