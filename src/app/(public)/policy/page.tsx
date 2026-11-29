import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";
import { fmtSar } from "@/lib/i18n/format";
import { getSetting } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/policy", await getLang());
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const lang = await getLang();
  const d = t(lang);
  const { content: raw, isPreview } = await getPublicContent((await searchParams).preview);
  const content = contentFor(raw, lang, fmtSar((await getSetting("booking")).priceHalalas, lang));
  return (
    <article className="card narrow" style={{ margin: "0 auto" }}>
      {isPreview && <div className="alert alert-info">{d.previewNote}</div>}
      <h1>{d.policyTitle}</h1>
      {content.sessionInfo && (
        <div className="session-info" id="session-terms">
          <h2>{d.sessionTitle}</h2>
          <Prose text={content.sessionInfo} />
        </div>
      )}
      <Prose text={content.policy} />
      <p className="small muted">{d.policyVersion}: {content.policyVersion}</p>
    </article>
  );
}
