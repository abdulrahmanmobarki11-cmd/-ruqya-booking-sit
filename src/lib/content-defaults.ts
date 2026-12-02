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
  /** نبذة عن الشيخ — الصفحة الرئيسية وصفحة تفاصيل الخدمة */
  aboutSheikh: string;
  aboutSheikhEn: string;
  /** منهج الرقية الشرعية */
  ruqyahMethod: string;
  ruqyahMethodEn: string;
  /**
   * طبيعة الجلسة (قائمة «- »). جزء من شروط الحجز: تظهر في صفحة تفاصيل الخدمة،
   * وفي أعلى سياسة الحجز، وقبل إرسال طلب الحجز والدفع. {price} يُستبدل بسعر الجلسة الحالي.
   */
  sessionInfo: string;
  sessionInfoEn: string;
  /** الأسئلة الشائعة: «## السؤال» ثم الجواب. */
  faq: string;
  faqEn: string;
  /** يتغيّر عند نشر نسخة جديدة من السياسات؛ يُسجَّل مع موافقة العميل */
  policyVersion: string;
}

export const DEFAULT_CONTENT: SiteContent = {
  serviceName: "الرقية الشرعية — الشيخ علاء المباركي",
  intro:
    "احجز موعد جلسة الرقية الشرعية الفردية مع الشيخ علاء المباركي بسهولة: اختر أقرب موعد متاح، وأدخل بيانات المريض، وسيتواصل معك المنسق لإتمام الدفع وتأكيد الموعد.",
  howItWorks:
    "1. حدّد عدد الأشخاص الذين يحتاجون قراءة، وأدخل لكل شخص: الاسم الثلاثي، العمر، رقم الهوية أو الإقامة، ثم رقم جوال (واتساب) واحد للطلب.\n2. اختر أقرب موعد متاح أو يومًا ووقتًا يناسبك (تُحجز مواعيد متتالية لكل الأشخاص).\n3. أرسل طلب الحجز: تظهر لك رسالة الدفع وبيانات الحساب البنكي وصورة الباركود.\n4. حوّل المبلغ خلال 6 ساعات وارفع إيصال التحويل (PDF).\n5. بعد تحقق المنسق من وصول المبلغ تصلك رسالة تأكيد الحجز.",
  policy: [
    "## تأكيد الحجز والدفع",
    "بعد إرسال طلب الحجز يُحجز الموعد لك بانتظار الدفع، وتظهر لك بيانات الحساب البنكي. يُرجى السداد بالتحويل البنكي خلال 6 ساعات من مشاركة الحساب البنكي، وإرسال إيصال التحويل (PDF) حفاظًا على حقك.",
    "كل جلسة لمريض واحد. يمكن حجز أكثر من مريض في طلب واحد بمواعيد متتالية، والمبلغ المطلوب هو سعر الجلسة مضروبًا في عدد المرضى.",
    "لا يُعدّ الموعد مؤكدًا إلا بعد تحقق المنسق من وصول المبلغ إلى الحساب، وتصلك حينها رسالة تأكيد برقم الحجز.",
    "إذا لم يتم السداد خلال المهلة يُلغى الموعد ويُتاح لغيرك، ويمكنك الحجز مرة أخرى حسب المواعيد المتوفرة.",
    "",
    "## الحضور",
    "- يُرجى الحضور قبل موعدك بربع ساعة.",
    "- يُرجى عدم التأخر عن موعدك أكثر من 15 دقيقة.",
    "",
    "## طلب التأجيل أو الاسترداد",
    "- تُقبل طلبات استرجاع مبلغ الحجز أو تأجيل الموعد عند إشعارنا عبر واتساب قبل الموعد بيوم (24 ساعة) على الأقل.",
    "- الاعتذار في يوم الموعد نفسه أو الغياب يخضع لهذه السياسة: لا يحق لك المطالبة بمبلغ الحجز، وقبول أي استرداد أو تأجيل استثناءً يعود لقرار الشيخ.",
    "- يُرجى إرفاق صورة رسالة تأكيد الحجز أو ذكر رقم الحجز عند إرسال الطلب.",
    "- يُنفَّذ الاسترداد المعتمد بتحويل بنكي إلى حسابك، وقد تختلف مدة ظهوره حسب البنك.",
    "",
    "## حقوقك",
    "لا تُسقط هذه السياسة أي حق مقرر لك بموجب الأنظمة السارية في المملكة العربية السعودية، وتُطبَّق بما لا يتعارض معها. نحتفظ بحق تحديث هذه السياسة، وتسري النسخة المعروضة وقت حجزك على حجزك.",
  ].join("\n"),
  privacy: [
    "## البيانات التي نجمعها",
    "نجمع البيانات اللازمة لإدارة الحجز: الاسم الثلاثي لكل مريض، ورقم الجوال (واتساب)، وعمر المريض، ورقم الهوية أو الإقامة، وتفاصيل الموعد، وحالة الدفع، وإيصال التحويل الذي ترفعه. لا نطلب منك عند الحجز وصف الحالة أو أي معلومات صحية.",
    "قد يدوّن المنسق ملاحظات مختصرة عن الحالة أثناء الزيارة لمتابعتها؛ تُحفظ مشفّرة، ولا يطّلع عليها إلا المنسق، ولا تُرسل لأي جهة خارجية.",
    "يُحفظ رقم الهوية أو الإقامة مشفّرًا، ولا يطّلع عليه إلا المنسق عند الحاجة.",
    "",
    "## بيانات الدفع",
    "يتم الدفع بالتحويل البنكي. لا نطلب بيانات بطاقتك البنكية ولا نخزنها. نحتفظ بحالة الدفع والمبلغ وإيصال التحويل (مشفّرًا) للتحقق من الدفع؛ ويُفحص الإيصال آليًا داخل نظامنا دون إرساله لأي جهة خارجية.",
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
    "1. Choose how many people need a reading, and enter for each person: full three-part name, age, and national ID or iqama number; then one WhatsApp mobile number for the booking.\n2. Choose the next available appointment, or a day and time that suits you (consecutive appointments are booked for everyone).\n3. Send your booking request: the payment message, bank account details and QR code are shown.\n4. Transfer the amount within 6 hours and upload the transfer receipt (PDF).\n5. Once the coordinator verifies the payment, you will receive a booking confirmation.",
  policyEn: [
    "## Booking confirmation and payment",
    "After you send a booking request, the appointment is held for you awaiting payment and the bank account details are shown. Please pay by bank transfer within 6 hours of receiving the bank details, and send the transfer receipt (PDF) to protect your rights.",
    "Each session is for one patient. You can book more than one patient in a single request with consecutive appointments; the amount due is the session fee multiplied by the number of patients.",
    "The appointment is confirmed only after the coordinator verifies that the payment has arrived, and you will then receive a confirmation message with your booking number.",
    "If payment is not made within the deadline, the appointment is cancelled and released to others. You can book again from the available times.",
    "",
    "## Attendance",
    "- Please arrive 15 minutes before your appointment.",
    "- Please do not be more than 15 minutes late.",
    "",
    "## Rescheduling or refund requests",
    "- Refund or rescheduling requests are accepted if you notify us on WhatsApp at least one day (24 hours) before the appointment.",
    "- Cancelling on the day of the appointment, or not attending, is subject to this policy: you are not entitled to claim the booking amount, and any exceptional refund or rescheduling is at the Sheikh's discretion.",
    "- Please include a screenshot of your booking confirmation or your booking number.",
    "- Approved refunds are made by bank transfer to your account; the time it takes to appear depends on your bank.",
    "",
    "## Your rights",
    "This policy does not waive any right you have under the laws in force in the Kingdom of Saudi Arabia and applies only to the extent consistent with them. We may update this policy; the version shown at the time of booking applies to your booking.",
  ].join("\n"),
  privacyEn: [
    "## Information we collect",
    "We collect what is needed to manage the booking: each patient's full name, the WhatsApp mobile number, age, national ID or iqama number, appointment details, payment status, and the transfer receipt you upload. We do not ask you for a description of the condition or any health information when booking.",
    "The coordinator may write brief notes about the case during the visit for follow-up; they are stored encrypted, seen only by the coordinator, and never sent to any outside party.",
    "The ID / iqama number is stored encrypted and is seen only by the coordinator when needed.",
    "",
    "## Payment information",
    "Payment is made by bank transfer. We do not ask for or store your card details. We keep the payment status, the amount and the transfer receipt (encrypted) to verify payment; the receipt is checked automatically within our system and is not sent to any outside party.",
    "",
    "## How we use your information",
    "We use your information only to confirm, remind you of and communicate about your appointment. We do not send marketing messages and do not sell or share your information, except with service providers needed to run bookings or where required by law.",
    "",
    "## Your rights",
    "You can ask to access, correct or delete your information by contacting us, subject to what the law requires us to keep (such as financial records).",
  ].join("\n"),
  contactTextEn: "For questions, rescheduling or refund requests, contact the coordinator on WhatsApp.",
  attendanceNotesEn: "• Please arrive 15 minutes before your appointment.\n• Please do not be more than 15 minutes late.",
  aboutSheikh: "الشيخ علاء المباركي لديه خبرة تزيد على 33 عامًا في مجال الرقية الشرعية، ويقدّم جلسات قراءة فردية وخاصة.",
  aboutSheikhEn: "Sheikh Alaa Al-Mubaraki has more than 33 years of experience in Ruqyah, and offers individual, private reading sessions.",
  ruqyahMethod:
    "تعتمد الرقية التي يقدمها الشيخ علاء المباركي على قراءة القرآن الكريم على المريض قراءةً فردية، وفق ما يلتزم به الشيخ في الرقية الشرعية فقط.",
  ruqyahMethodEn:
    "The Ruqyah offered by Sheikh Alaa Al-Mubaraki is based on reciting the Holy Quran over the patient individually, strictly in line with the Sheikh's practice of Ruqyah.",
  sessionInfo: [
    "- الرقية فردية وخاصة، ولا توجد قراءة جماعية.",
    "- كل موعد مخصص لمريض واحد فقط.",
    "- رسوم الجلسة {price}، وتشمل قراءة فردية مدتها 10 دقائق.",
    "- يبدأ احتساب العشر دقائق عند بدء الشيخ بالقراءة. شرح الحالة أو الاستفسارات قبل القراءة لا يدخل ضمن مدة القراءة.",
    "- إذا رغب شخصان بالرقية، فيلزم حجز موعد مستقل لكل شخص؛ لكل شخص قراءة ووقت وجلسة خاصة، حتى لو حضرا معًا.",
    "- يُسمح للمريض بمرافق واحد للمساعدة فقط. لا تشمل القراءة المرافق، وإذا رغب بالرقية فعليه حجز جلسة مستقلة.",
    "- الحجز خاص بالمريض صاحب الموعد ويُستخدم لمرة واحدة.",
  ].join("\n"),
  sessionInfoEn: [
    "- Ruqyah is individual and private; there is no group reading.",
    "- Each appointment is for one patient only.",
    "- The session fee is {price} and covers an individual reading of 10 minutes.",
    "- The 10 minutes start when the Sheikh begins reading. Explaining the condition or asking questions before the reading is not counted in the reading time.",
    "- If two people want Ruqyah, each must book a separate appointment; each person has their own reading, time and session, even if they come together.",
    "- The patient may bring one companion, to assist only. The reading does not include the companion; if the companion wants Ruqyah, they must book a separate session.",
    "- The booking belongs to the patient named on it and can be used only once.",
  ].join("\n"),
  faq: [
    "## هل الرقية فردية أم جماعية؟",
    "الرقية فردية وخاصة، ولا توجد قراءة جماعية. كل موعد مخصص لمريض واحد فقط.",
    "## كم رسوم الجلسة ومدتها؟",
    "رسوم الجلسة {price}، وتشمل قراءة فردية مدتها 10 دقائق.",
    "## متى يبدأ احتساب العشر دقائق؟",
    "يبدأ احتساب العشر دقائق عند بدء الشيخ بالقراءة. شرح الحالة أو الاستفسارات قبل القراءة لا يدخل ضمن مدة القراءة.",
    "## نحن شخصان ونرغب بالرقية، هل يكفي موعد واحد؟",
    "لا. يلزم حجز موعد مستقل لكل شخص؛ لكل شخص قراءة ووقت وجلسة خاصة، حتى لو حضرا معًا.",
    "## هل يمكن أن يحضر معي مرافق؟",
    "يُسمح للمريض بمرافق واحد للمساعدة فقط. لا تشمل القراءة المرافق، وإذا رغب بالرقية فعليه حجز جلسة مستقلة.",
    "## هل يمكن أن يستخدم شخص آخر حجزي؟",
    "لا. الحجز خاص بالمريض صاحب الموعد ويُستخدم لمرة واحدة.",
    "## هل تشمل الجلسة الكي أو وصفات الطب الشعبي؟",
    "لا. تعتمد الرقية على قراءة القرآن الكريم على المريض قراءةً فردية، ولا تشمل الجلسة الكي أو وصفات الطب الشعبي أو ممارسات علاجية أخرى.",
    "## كيف أتواصل مع خدمة العملاء؟",
    "التواصل مع خدمة العملاء والاستفسارات عبر واتساب فقط، خلال ساعات خدمة العملاء الموضحة في صفحة التواصل.",
    "## هل يمكن الحجز يوم السبت؟",
    "لا. يوم السبت مخصص لاستفسارات واتساب، وليس يومًا لحجوزات جلسات الرقية.",
  ].join("\n"),
  faqEn: [
    "## Is Ruqyah individual or in a group?",
    "Ruqyah is individual and private; there is no group reading. Each appointment is for one patient only.",
    "## What is the session fee and length?",
    "The session fee is {price} and covers an individual reading of 10 minutes.",
    "## When do the 10 minutes start?",
    "The 10 minutes start when the Sheikh begins reading. Explaining the condition or asking questions before the reading is not counted in the reading time.",
    "## Two of us want Ruqyah. Is one appointment enough?",
    "No. Each person must book a separate appointment; each person has their own reading, time and session, even if they come together.",
    "## Can someone come with me?",
    "The patient may bring one companion, to assist only. The reading does not include the companion; if the companion wants Ruqyah, they must book a separate session.",
    "## Can someone else use my booking?",
    "No. The booking belongs to the patient named on it and can be used only once.",
    "## Does the session include cauterization or folk remedies?",
    "No. The Ruqyah is based on reciting the Holy Quran over the patient individually; the session does not include cauterization (kayy), folk-medicine remedies or any other treatment practices.",
    "## How do I contact customer service?",
    "Customer service and inquiries are by WhatsApp only, during the customer service hours shown on the contact page.",
    "## Can I book on Saturday?",
    "No. Saturday is for WhatsApp inquiries only; it is not a day for Ruqyah session bookings.",
  ].join("\n"),
  // 4: أُضيفت «طبيعة الجلسة». 5: حجز عدة مرضى، والإيصال، ومهلة 24 ساعة للاسترداد/التأجيل، وملاحظات الحالة. 6: «قبل الموعد بيوم»، واعتذار اليوم نفسه بقرار الشيخ.
  policyVersion: "6",
};
