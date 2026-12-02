import { headers } from "next/headers";

/** بيانات منظمة JSON-LD (لا تُنفَّذ كسكربت؛ تحمل رمز nonce لتوافق سياسة أمان المحتوى). */
export async function JsonLd({ data }: { data: unknown }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: json }} />;
}
