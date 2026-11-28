import "server-only";
import { integrationStatus } from "@/lib/env";

/**
 * إرسال عبر WhatsApp Business Cloud API (Meta).
 * الرسائل التي تبدأ بها المنشأة تتطلب قوالب معتمدة مسبقًا لدى Meta؛ لذلك نرسل قالبًا باسمه مع متغيراته.
 * ⚠️ لم يُتحقق من الوثائق الحالية لـ Meta من بيئة التطوير (الشبكة محجوبة). صيغة الطلب مبنية على المعرفة السابقة
 * (POST https://graph.facebook.com/{version}/{phone_number_id}/messages) ويجب اختبارها قبل الاعتماد عليها.
 */
export type SendResult = { status: "sent" | "failed" | "pending_setup"; providerMessageId: string | null; error: string | null };

export async function sendWhatsAppTemplate(toPhone: string, template: string | undefined, params: string[], langCode?: string): Promise<SendResult> {
  if (!integrationStatus().whatsapp.configured || !template) {
    return { status: "pending_setup", providerMessageId: null, error: "خدمة واتساب غير مفعّلة" };
  }
  const version = process.env.WHATSAPP_API_VERSION;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toPhone,
        type: "template",
        template: {
          name: template,
          language: { code: langCode || process.env.WHATSAPP_TEMPLATE_LANG || "ar" },
          components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }],
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const j = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!res.ok) return { status: "failed", providerMessageId: null, error: `HTTP ${res.status}: ${j.error?.message ?? ""}`.slice(0, 300) };
    return { status: "sent", providerMessageId: j.messages?.[0]?.id ?? null, error: null };
  } catch (e) {
    return { status: "failed", providerMessageId: null, error: (e as Error).message.slice(0, 300) };
  }
}
