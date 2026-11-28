"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { ruleBasedSuggestions } from "@/lib/admin/improvement-rules";
import type { ActionResult } from "@/components/ActionForm";

const STATUSES = ["new", "in_review", "accepted", "rejected", "implemented"] as const;
const t = (fd: FormData, k: string, max = 2000) => String(fd.get(k) ?? "").trim().slice(0, max);

export async function addImprovementAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("improvements.manage");
  const source = fd.get("source") === "ai" ? "ai" : "user";
  const v = { title: t(fd, "title", 200), problem: t(fd, "problem"), evidence: t(fd, "evidence"), proposal: t(fd, "proposal"), expected_impact: t(fd, "expected_impact"), risks: t(fd, "risks") };
  if (!v.title || !v.problem || !v.proposal) return { error: "العنوان والمشكلة والاقتراح مطلوبة" };
  await db.insertInto("improvements").values({ ...v, evidence: v.evidence || "—", expected_impact: v.expected_impact || "—", risks: v.risks || "—", source, created_by: user.id }).execute();
  await audit(user, "improvement.add", v.title, { source });
  revalidatePath("/admin/improvements");
  return { ok: "أُضيف إلى سجل فرص التحسين بحالة «جديد»." };
}

export async function generateRuleSuggestionsAction(_prev?: ActionResult, _fd?: FormData): Promise<ActionResult> { void _prev; void _fd;
  const user = await requireUser("improvements.manage");
  const list = await ruleBasedSuggestions();
  const existing = new Set((await db.selectFrom("improvements").select("title").where("status", "in", ["new", "in_review"]).execute()).map((r) => r.title));
  const fresh = list.filter((s) => !existing.has(s.title));
  if (fresh.length) await db.insertInto("improvements").values(fresh.map((s) => ({ ...s, source: "rules" as const, created_by: user.id }))).execute();
  await audit(user, "improvement.rules", null, { added: fresh.length });
  revalidatePath("/admin/improvements");
  return { ok: fresh.length ? `أُضيف ${fresh.length} اقتراح من المؤشرات.` : "لا توجد اقتراحات جديدة من المؤشرات الحالية." };
}

export async function decideImprovementAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("improvements.manage");
  const status = String(fd.get("status")) as (typeof STATUSES)[number];
  if (!STATUSES.includes(status)) return { error: "حالة غير صالحة" };
  if (["accepted", "rejected", "implemented"].includes(status) && user.role !== "admin") return { error: "القبول أو الرفض أو التعليم كمنفّذ قرار المدير" };
  await db.updateTable("improvements").set({ status, decision_note: t(fd, "note", 500) || null, decided_by: user.id, decided_by_name: user.name, decided_at: new Date() })
    .where("id", "=", String(fd.get("id"))).execute();
  await audit(user, "improvement.decide", String(fd.get("id")), { status });
  revalidatePath("/admin/improvements");
  return { ok: "حُدّثت الحالة. تذكير: تطبيق أي تغيير يتم يدويًا من الصفحة المختصة مع المعاينة." };
}
