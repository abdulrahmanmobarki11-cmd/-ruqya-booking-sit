import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/privacy", await getLang());
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const lang = await getLang();
  const d = t(lang);
  const { content: raw, isPreview } = await getPublicContent((await searchParams).preview);
  const content = contentFor(raw, lang);
  return (
    <article className="card narrow" style={{ margin: "0 auto" }}>
      {isPreview && <div className="alert alert-info">{d.previewNote}</div>}
      <h1>{d.privacyTitle}</h1>
      <Prose text={content.privacy} />
      <p className="small muted">{d.policyVersion}: {content.policyVersion}</p>
    </article>
  );
}
