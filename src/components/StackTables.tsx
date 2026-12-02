"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * يجهّز جداول البيانات للعرض على الجوال: يضع اسم العمود على كل خلية (data-label)
 * فيعرضها CSS كبطاقات مرتبة بدل جدول يحتاج تمريرًا أفقيًا. لا يغيّر شيئًا على الشاشات الكبيرة أو عند الطباعة.
 */
function label(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>("table.data:not(.no-stack)").forEach((table) => {
    const heads: string[] = [];
    table.querySelectorAll("thead tr:first-child th").forEach((th) => {
      const span = (th as HTMLTableCellElement).colSpan || 1;
      for (let i = 0; i < span; i++) heads.push((th.textContent ?? "").trim());
    });
    if (!heads.length) return;
    table.classList.add("stacked");
    table.closest(".table-wrap")?.classList.add("stackable");
    table.querySelectorAll("tbody tr").forEach((tr) => {
      let col = 0;
      tr.querySelectorAll(":scope > td, :scope > th").forEach((cell) => {
        const c = cell as HTMLTableCellElement;
        const want = c.colSpan > 1 ? "" : heads[col] ?? "";
        if (c.getAttribute("data-label") !== want) c.setAttribute("data-label", want);
        col += c.colSpan || 1;
      });
    });
  });
}

export function StackTables() {
  const path = usePathname();
  useEffect(() => {
    label(document);
    let queued = false;
    const obs = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; label(document); });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [path]);
  return null;
}
