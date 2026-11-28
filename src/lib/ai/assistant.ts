import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/session";
import { monthlyAiSpendUsd } from "@/lib/admin/stats";
import { integrationStatus } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { riyadhDay } from "@/lib/time";
import { toolsFor } from "./tools";

export interface AssistantTurn { role: "user" | "assistant"; text: string }
export interface Proposal { title: string; problem: string; evidence: string; proposal: string; expected_impact: string; risks: string }
export type AssistantResult = { ok: true; text: string; proposals: Proposal[]; warning?: string } | { ok: false; error: string };

const SYSTEM = `أنت مساعد إداري داخلي باللغة العربية للوحة إدارة موقع حجز مواعيد «الرقية الشرعية — الشيخ علاء المباركي».
مهمتك: الإجابة عن الأسئلة الإدارية من بيانات الموقع المجمّعة عبر الأدوات، وإعداد ملخصات، وتحليل المؤشرات، واقتراح تحسينات في توزيع المواعيد والإعلانات وسير العمل، وشرح استخدام اللوحة، وكتابة مسودات رسائل وإعلانات ليعتمدها المدير.

قواعد ملزمة:
- لا تقدّم تشخيصًا صحيًا ولا وعودًا علاجية ولا فتاوى شرعية. إن سُئلت عن ذلك فاعتذر بلطف ووضّح أن دورك إداري فقط.
- لا تستطيع تنفيذ أي إجراء: لا تأكيد أو إلغاء حجز، ولا استرداد، ولا تغيير سعر أو سياسة أو صلاحية أو إعداد، ولا تعديل كود أو نشر. إن طُلب ذلك فاشرح أين ينفذه المستخدم المخوّل بنفسه في اللوحة.
- لا تطلب أسماء العملاء أو أرقامهم أو أي معلومات صحية، ولا تحاول استنتاج هوية أحد.
- اعتمد على نتائج الأدوات فقط في الأرقام. إن كانت البيانات ناقصة أو العينة صغيرة فقل ذلك صراحة.
- ميّز بوضوح بين الحقائق من البيانات وبين التقدير أو الاقتراح (ابدأ التقدير بكلمة «تقدير:» والاقتراح بكلمة «اقتراح:»).
- لاقتراحات التحسين المنظّمة استخدم أداة propose_improvement ليقرر المستخدم حفظها.
- المسودات (رسائل/إعلانات) اكتبها بوضوح تحت عنوان «مسودة للاعتماد».
- الأوقات بتوقيت الرياض. كن موجزًا ومنظمًا.`;

/** إخفاء ما يشبه أرقام الجوال من نص المستخدم قبل إرساله لمزوّد خارجي. */
function redact(s: string) {
  return s.replace(/(\+?\d[\d\s-]{7,}\d)/g, "[رقم محذوف]").slice(0, 4000);
}

export async function aiAvailability() {
  const st = integrationStatus().ai;
  const settings = await getSetting("ai");
  const budget = settings.monthlyBudgetUsd ?? Number(process.env.AI_MONTHLY_BUDGET_USD ?? 0);
  const spent = await monthlyAiSpendUsd();
  const alertRatio = Number(process.env.AI_BUDGET_ALERT_RATIO ?? 0.8);
  let reason: string | null = null;
  if (!st.configured) reason = "المساعد غير مهيأ: اضبط AI_PROVIDER=anthropic ومفتاح ANTHROPIC_API_KEY في متغيرات البيئة.";
  else if (!settings.enabled) reason = "المساعد معطّل من إعدادات «الأمان والتكاملات».";
  else if (!(budget > 0)) reason = "لم يُحدَّد حد إنفاق شهري للمساعد (AI_MONTHLY_BUDGET_USD).";
  else if (spent >= budget) reason = `بلغ الإنفاق الشهري الحد المحدد (${spent.toFixed(2)} من ${budget} دولار). يعود المساعد مع بداية الشهر أو برفع الحد.`;
  return { available: reason === null, reason, budget, spent, nearLimit: budget > 0 && spent >= budget * alertRatio, model: st.model };
}

export async function runAssistant(user: CurrentUser, history: AssistantTurn[], question: string): Promise<AssistantResult> {
  const avail = await aiAvailability();
  if (!avail.available) return { ok: false, error: avail.reason! };

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120_000 });
  const tools = toolsFor(user);
  const priceIn = Number(process.env.AI_PRICE_INPUT_PER_MTOK ?? 4);
  const priceOut = Number(process.env.AI_PRICE_OUTPUT_PER_MTOK ?? 20);

  // سياق المحادثة السابقة يُرسل كنص (آخر 6 أدوار، منقّحًا)؛ لا تُعاد صياغة أدوار المساعد السابقة.
  const transcript = history.slice(-6).map((h) => `${h.role === "user" ? "المستخدم" : "المساعد"}: ${redact(h.text).slice(0, 1500)}`).join("\n");
  const messages: Anthropic.Beta.BetaMessageParam[] = [{
    role: "user",
    content: `تاريخ اليوم (الرياض): ${riyadhDay()}. دور المستخدم: ${user.role}.\n${transcript ? `سياق المحادثة السابقة:\n${transcript}\n\n` : ""}السؤال: ${redact(question)}`,
  }];
  const proposals: Proposal[] = [];

  for (let iter = 0; iter < 6; iter++) {
    const spent = await monthlyAiSpendUsd();
    if (spent >= avail.budget) return { ok: false, error: "بلغ الإنفاق الشهري الحد المحدد أثناء المعالجة." };
    let res: Anthropic.Beta.BetaMessage;
    try {
      res = await client.beta.messages.create({
        model: avail.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        system: SYSTEM,
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema, strict: true })),
        messages,
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "مفتاح مزوّد الذكاء الاصطناعي غير صالح." };
      if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "تجاوز حد الطلبات لدى المزوّد. حاول بعد قليل." };
      if (e instanceof Anthropic.APIConnectionError) return { ok: false, error: "تعذر الاتصال بمزوّد الذكاء الاصطناعي." };
      if (e instanceof Anthropic.APIError) return { ok: false, error: `خطأ من المزوّد (${e.status ?? "?"}).` };
      throw e;
    }
    const u = res.usage;
    const inTok = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    await db.insertInto("ai_usage").values({
      user_id: user.id, model: res.model, input_tokens: inTok, output_tokens: u.output_tokens ?? 0,
      cost_usd: (inTok * priceIn + (u.output_tokens ?? 0) * priceOut) / 1e6,
    }).execute();

    if (res.stop_reason === "refusal") return { ok: false, error: "اعتذر المساعد عن هذا الطلب." };
    if (res.stop_reason === "max_tokens") return { ok: false, error: "انقطعت الإجابة لطولها. جرّب سؤالًا أضيق." };

    const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || toolUses.length === 0) {
      const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      return { ok: true, text: text || "—", proposals, warning: avail.nearLimit ? "تنبيه: اقترب الإنفاق الشهري من الحد المحدد." : undefined };
    }

    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      const tool = tools.find((t) => t.name === tu.name);
      if (!tool) { results.push({ type: "tool_result", tool_use_id: tu.id, content: "أداة غير متاحة لهذا المستخدم", is_error: true }); continue; }
      try {
        const input = (tu.input ?? {}) as Record<string, unknown>;
        const out = await tool.run(input, user);
        if (tool.name === "propose_improvement") proposals.push(input as unknown as Proposal);
        results.push({ type: "tool_result", tool_use_id: tu.id, content: JSON.stringify(out).slice(0, 20000) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: tu.id, content: `خطأ: ${(e as Error).message.slice(0, 200)}`, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return { ok: false, error: "تجاوزت المعالجة الحد الأقصى من الخطوات." };
}
