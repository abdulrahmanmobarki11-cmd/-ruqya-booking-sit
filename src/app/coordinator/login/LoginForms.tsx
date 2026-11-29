"use client";

import { ActionForm, SubmitButton, type ActionResult } from "@/components/ActionForm";
import { loginAction, mfaAction } from "./actions";

export function LoginForm() {
  return (
    <ActionForm action={loginAction as (p: ActionResult, fd: FormData) => Promise<ActionResult>}>
      <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" name="email" type="email" autoComplete="username" dir="ltr" required /></div>
      <div className="field"><label htmlFor="password">كلمة المرور</label><input id="password" name="password" type="password" autoComplete="current-password" dir="ltr" required /></div>
      <SubmitButton className="btn btn-block">دخول</SubmitButton>
    </ActionForm>
  );
}

export function MfaForm() {
  return (
    <ActionForm action={mfaAction as (p: ActionResult, fd: FormData) => Promise<ActionResult>}>
      <div className="field">
        <label htmlFor="code">رمز التحقق من تطبيق المصادقة</label>
        <input id="code" name="code" type="text" autoComplete="one-time-code" maxLength={12} dir="ltr" required aria-describedby="code-hint" />
        <div className="hint" id="code-hint">6 أرقام من التطبيق، أو رمز استعادة (مثل abcde-fghjk) إن فقدت جوالك.</div>
      </div>
      <SubmitButton className="btn btn-block">تحقق</SubmitButton>
    </ActionForm>
  );
}
