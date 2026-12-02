/** يبني ملف PDF بسيطًا صالحًا (نص لاتيني) لاختبار فحص الإيصالات — بلا بيانات حقيقية. */
export function makePdf(lines: string[], info: Record<string, string> = {}, opts: { extraEof?: boolean } = {}): Buffer {
  const esc = (t: string) => t.replace(/[\\()]/g, (m) => `\\${m}`);
  const content = `BT /F1 12 Tf 50 750 Td 14 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const infoStr = Object.entries(info).map(([k, v]) => `/${k} (${esc(v)})`).join(" ");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< ${infoStr} >>`,
  ];
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  if (opts.extraEof) out += "% incremental update\n%%EOF\n";
  return Buffer.from(out, "latin1");
}

/** «2026-11-28 19:45» بتوقيت الرياض */
export function riyadhStamp(d: Date) {
  const r = new Date(d.getTime() + 3 * 3600_000).toISOString();
  return `${r.slice(0, 10)} ${r.slice(11, 16)}`;
}
/** صيغة تاريخ PDF */
export function pdfDate(d: Date) {
  return `D:${d.toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z`;
}
