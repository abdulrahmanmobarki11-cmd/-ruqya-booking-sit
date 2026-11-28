import { Fragment } from "react";

/** عارض نصوص بسيط وآمن (عناوين ##، قوائم -، فقرات) — بلا HTML خام. */
export function Prose({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split(/\r?\n/);
  let list: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) { blocks.push(<p key={blocks.length}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{l}</Fragment>)}</p>); para = []; }
    if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((l, i) => <li key={i}>{l}</li>)}</ul>); list = []; }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (line.startsWith("## ")) { flush(); blocks.push(<h2 key={blocks.length}>{line.slice(3)}</h2>); continue; }
    if (/^[-•]\s+/.test(line)) { if (para.length) { const l = list; list = []; flush(); list = l; } list.push(line.replace(/^[-•]\s+/, "")); continue; }
    if (list.length) flush();
    para.push(line);
  }
  flush();
  return <div className="prose">{blocks}</div>;
}
