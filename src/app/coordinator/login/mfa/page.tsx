import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { MfaForm } from "../LoginForms";

export const metadata: Metadata = { title: "التحقق الثنائي", robots: { index: false } };

export default async function Mfa() {
  const u = await getSessionUser();
  if (!u) redirect("/coordinator/login");
  if (u.mfaVerified) redirect("/coordinator");
  return (
    <main className="container" style={{ maxWidth: 420, paddingTop: 48 }}>
      <div className="card"><h1>التحقق الثنائي</h1><MfaForm /></div>
    </main>
  );
}
