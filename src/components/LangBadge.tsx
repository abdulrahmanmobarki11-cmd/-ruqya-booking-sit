/** علامة لغة العميل (تُرسل رسائله بها). */
export function LangBadge({ lang }: { lang: string | null | undefined }) {
  if (lang !== "en") return null;
  return <span className="tag tag-new" title="حجز بالإنجليزية — رسائله تُرسل بالإنجليزية">English</span>;
}
