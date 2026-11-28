"use server";

import { requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/ratelimit";
import { runAssistant, type AssistantResult, type AssistantTurn } from "@/lib/ai/assistant";

export async function askAssistantAction(history: AssistantTurn[], question: string): Promise<AssistantResult> {
  const user = await requireUser("assistant.use");
  const q = String(question ?? "").trim();
  if (!q) return { ok: false, error: "اكتب سؤالك" };
  if (!(await rateLimit(`ai:${user.id}`, 30, 3600))) return { ok: false, error: "تجاوزت عدد الأسئلة المسموح به في الساعة." };
  const safeHistory = (Array.isArray(history) ? history : []).filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string");
  await audit(user, "assistant.ask", null, { length: q.length }); // لا نسجّل نص السؤال
  return runAssistant(user, safeHistory, q);
}
