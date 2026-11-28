import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";

export const metadata: Metadata = { title: "سياسة الحجز والتأجيل والاسترداد" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const { content, isPreview } = await getPublicContent((await searchParams).preview);
  return (
    <article className="card narrow" style={{ margin: "0 auto" }}>
      {isPreview && <div className="alert alert-info">وضع المعاينة: مسودة غير منشورة.</div>}
      <h1>سياسة الحجز والتأجيل والاسترداد</h1>
      <Prose text={content.policy} />
      <p className="small muted">إصدار السياسة: {content.policyVersion}</p>
    </article>
  );
}
