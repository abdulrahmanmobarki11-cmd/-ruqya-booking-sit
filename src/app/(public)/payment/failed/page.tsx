import type { Metadata } from "next";
import Link from "next/link";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t(await getLang()).failedTitle, robots: { index: false } };
}

export default async function Failed({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const d = t(await getLang());
  const reason = (await searchParams).reason ?? "payment_failed";
  return (
    <div className="card narrow" style={{ margin: "0 auto" }}>
      <h1>{reason === "unpaid_deadline" ? d.cancelledTitle : d.failedTitle}</h1>
      <div className="alert alert-danger">{d.failReasons[reason] ?? d.failReasons.payment_failed}</div>
      <p>{d.bookAgainBody}</p>
      {reason !== "unpaid_deadline" && <p className="small muted">{d.chargedNote}</p>}
      <div className="row">
        <Link className="btn" href="/book">{d.bookAgain}</Link>
        <Link className="btn btn-secondary" href="/contact">{d.navContact}</Link>
      </div>
    </div>
  );
}
