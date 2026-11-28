/** المحتوى الافتراضي للموقع — قابل للتعديل من لوحة المنسق (مسودة ← معاينة ← نشر). */
export interface SiteContent {
  serviceName: string;
  intro: string;
  howItWorks: string;
  policy: string;
  privacy: string;
  contactText: string;
  /** تعليمات الحضور — تظهر قبل الحجز وفي صفحة الحالة ورسالة التأكيد */
  attendanceNotes: string;
  /** النسخ الإنجليزية لواجهة العميل */
  serviceNameEn: string;
  introEn: string;
  howItWorksEn: string;
  policyEn: string;
  privacyEn: string;
  contactTextEn: string;
  attendanceNotesEn: string;
  /** يتغيّر عند نشر نسخة جديدة من السياسات؛ يُسجَّل مع موافقة العميل */
  policyVersion: string;
}

export const DEFAULT_CONTENT: SiteContent = {
  serviceName: "الرقية الشرعية — الشيخ علاء المباركي",
  intro:
    "احجز موعد جلسة الرقية الشرعية الفردية مع الشيخ علاء المباركي بسهولة: اختر أقرب موعد متاح، وأدخل بيانات المريض، وسيتواصل معك المنسق لإتمام الدفع وتأكيد الموعد.",
  howItWorks:
    "1. اختر أقرب موعد متاح أو يومًا ووقتًا يناسبك.\n2. أدخل بيانات المريض: الاسم الثلاثي، الجوال (واتساب)، العمر، رقم الهوية أو الإقامة.\n3. أرسل طلب الحجز.\n4. يتواصل معك المنسق عبر واتساب للدفع بالتحويل البنكي خلال 6 ساعات.\n5. بعد تأكيد الدفع تصلك رسالة تأكيد الحجز.",
  policy: [
    "## تأكيد الحجز والدفع",
    "بعد إرسال طلب الحجز يُحجز الموعد لك بانتظار الدفع، ويتواصل معك المنسق عبر واتساب لإتمام الدفع بالتحويل البنكي خلال 6 ساعات.",
    "لا يُعدّ الموعد مؤكدًا إلا بعد تأكيد المنسق استلام المبلغ، وتصلك حينها رسالة تأكيد برقم الحجز.",
    "إذا لم يتم السداد خلال المهلة يُلغى الموعد ويُتاح لغيرك، ويمكنك الحجز مرة أخرى حسب المواعيد المتوفرة.",
    "",
    "## الحضور",
    "- يُرجى الحضور قبل موعدك بربع ساعة.",
    "- يُرجى عدم التأخر عن موعدك أكثر من 15 دقيقة.",
    "",
    "## طلب التأجيل أو الاسترداد",
    "- يمكنك طلب تأجيل الموعد أو استرداد المبلغ بالتواصل مع المنسق عبر واتساب قبل موعدك بيوم على الأقل.",
    "- يُرجى إرفاق صورة رسالة تأكيد الحجز أو ذكر رقم الحجز عند إرسال الطلب.",
    "- الطلبات التي تصل في يوم الموعد، وحالات عدم الحضور، تُعرض على الشيخ أو المنسق للنظر فيها، وقد تُقبل إعادة الجدولة استثنائيًا عند وجود عذر.",
    "- يُنفَّذ الاسترداد المعتمد بتحويل بنكي إلى حسابك، وقد تختلف مدة ظهوره حسب البنك.",
    "",
    "## حقوقك",
    "لا تُسقط هذه السياسة أي حق مقرر لك بموجب الأنظمة السارية في المملكة العربية السعودية، وتُطبَّق بما لا يتعارض معها. نحتفظ بحق تحديث هذه السياسة، وتسري النسخة المعروضة وقت حجزك على حجزك.",
  ].join("\n"),
  privacy: [
    "## البيانات التي نجمعها",
    "نجمع البيانات اللازمة لإدارة الحجز: الاسم الثلاثي للمريض، ورقم الجوال (واتساب)، وعمر المريض، ورقم الهوية أو الإقامة، وتفاصيل الموعد، وحالة الدفع. لا نطلب وصف الحالة أو أي معلومات صحية.",
    "يُحفظ رقم الهوية أو الإقامة مشفّرًا، ولا يطّلع عليه إلا المنسق عند الحاجة.",
    "",
    "## بيانات الدفع",
    "يتم الدفع بالتحويل البنكي. لا نطلب بيانات بطاقتك البنكية ولا نخزنها، ونحتفظ فقط بحالة الدفع والمبلغ ومرجع التحويل.",
    "",
    "## استخدام البيانات",
    "نستخدم بياناتك لتأكيد الموعد والتذكير به والتواصل بشأنه فقط، ولا نرسل رسائل تسويقية، ولا نبيع بياناتك أو نشاركها إلا مع مزوّدي الخدمات اللازمين لتشغيل الحجز (مثل بوابة الدفع وخدمة الرسائل) أو حين يلزم النظام بذلك.",
    "",
    "## حقوقك",
    "يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها بالتواصل معنا، مع مراعاة ما توجب الأنظمة الاحتفاظ به (مثل السجلات المالية).",
  ].join("\n"),
  contactText: "للاستفسارات وطلبات التأجيل أو الاسترداد، تواصل مع المنسق عبر واتساب.",
  attendanceNotes: "• يُرجى الحضور قبل موعدك بربع ساعة.\n• يُرجى عدم التأخر عن موعدك أكثر من 15 دقيقة.",
  serviceNameEn: "Ruqyah — Sheikh Alaa Al-Mubaraki",
  introEn:
    "Book an individual Ruqyah session with Sheikh Alaa Al-Mubaraki: choose the next available appointment, enter the patient's details, and the coordinator will contact you to complete payment and confirm your appointment.",
  howItWorksEn:
    "1. Choose the next available appointment, or a day and time that suits you.\n2. Enter the patient's details: full three-part name, WhatsApp mobile, age, and national ID or iqama number.\n3. Send your booking request.\n4. The coordinator will contact you on WhatsApp to pay by bank transfer within 6 hours.\n5. Once payment is confirmed, you will receive a booking confirmation.",
  policyEn: [
    "## Booking confirmation and payment",
    "After you send a booking request, the appointment is held for you awaiting payment, and the coordinator will contact you on WhatsApp to complete payment by bank transfer within 6 hours.",
    "The appointment is confirmed only after the coordinator confirms receipt of the payment, and you will then receive a confirmation message with your booking number.",
    "If payment is not made within the deadline, the appointment is cancelled and released to others. You can book again from the available times.",
    "",
    "## Attendance",
    "- Please arrive 15 minutes before your appointment.",
    "- Please do not be more than 15 minutes late.",
    "",
    "## Rescheduling or refund requests",
    "- You can request to reschedule or a refund by messaging the coordinator on WhatsApp at least one day before your appointment.",
    "- Please include a screenshot of your booking confirmation or your booking number.",
    "- Requests made on the day of the appointment, and missed appointments, are referred to the Sheikh or the coordinator, who may approve rescheduling as an exception when there is a valid excuse.",
    "- Approved refunds are made by bank transfer to your account; the time it takes to appear depends on your bank.",
    "",
    "## Your rights",
    "This policy does not waive any right you have under the laws in force in the Kingdom of Saudi Arabia and applies only to the extent consistent with them. We may update this policy; the version shown at the time of booking applies to your booking.",
  ].join("\n"),
  privacyEn: [
    "## Information we collect",
    "We collect what is needed to manage the booking: the patient's full name, WhatsApp mobile number, age, national ID or iqama number, appointment details and payment status. We do not ask for a description of the condition or any health information.",
    "The ID / iqama number is stored encrypted and is seen only by the coordinator when needed.",
    "",
    "## Payment information",
    "Payment is made by bank transfer. We do not ask for or store your card details; we keep only the payment status, amount and transfer reference.",
    "",
    "## How we use your information",
    "We use your information only to confirm, remind you of and communicate about your appointment. We do not send marketing messages and do not sell or share your information, except with service providers needed to run bookings or where required by law.",
    "",
    "## Your rights",
    "You can ask to access, correct or delete your information by contacting us, subject to what the law requires us to keep (such as financial records).",
  ].join("\n"),
  contactTextEn: "For questions, rescheduling or refund requests, contact the coordinator on WhatsApp.",
  attendanceNotesEn: "• Please arrive 15 minutes before your appointment.\n• Please do not be more than 15 minutes late.",
  policyVersion: "3",
};
