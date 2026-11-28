import type { Metadata } from "next";
import { LoginForm } from "./LoginForms";

export const metadata: Metadata = { title: "دخول لوحة الإدارة", robots: { index: false, follow: false } };

export default function Login() {
  return (
    <main className="container" style={{ maxWidth: 420, paddingTop: 48 }}>
      <div className="card">
        <h1>لوحة الإدارة</h1>
        <p className="muted small">للمخوّلين فقط. تُسجَّل جميع محاولات الدخول.</p>
        <LoginForm />
      </div>
    </main>
  );
}
