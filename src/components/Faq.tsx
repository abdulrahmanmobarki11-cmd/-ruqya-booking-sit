import { Prose } from "@/components/Prose";

/** يحوّل نص «## السؤال» ثم الجواب إلى أسئلة قابلة للطي (مناسبة للجوال). */
export function Faq({ text }: { text: string }) {
  const items: { q: string; a: string[] }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.startsWith("## ")) items.push({ q: line.slice(3).trim(), a: [] });
    else if (items.length) items.at(-1)!.a.push(line);
  }
  if (!items.length) return <Prose text={text} />;
  return (
    <div className="faq">
      {items.map((it, i) => (
        <details key={i} className="faq-item">
          <summary>{it.q}</summary>
          <Prose text={it.a.join("\n")} />
        </details>
      ))}
    </div>
  );
}
