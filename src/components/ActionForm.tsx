"use client";

import { createContext, startTransition, useActionState, useContext } from "react";

export type ActionResult = { error?: string; ok?: string } | undefined;

const PendingContext = createContext(false);

export function SubmitButton({ children, className = "btn", confirm, name, value }: {
  children: React.ReactNode; className?: string; confirm?: string; name?: string; value?: string;
}) {
  const pending = useContext(PendingContext);
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending} name={name} value={value}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending ? "جارٍ التنفيذ…" : children}
    </button>
  );
}

/**
 * نموذج يستدعي إجراء خادم ويعرض نتيجته. يُرسل يدويًا (بدل action=) كي لا تُمسح الحقول عند ظهور خطأ،
 * مع تمرير الزر الضاغط (name/value) ضمن البيانات.
 */
export function ActionForm({ action, children, className }: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  children: React.ReactNode; className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => dispatch(fd));
      }}
    >
      {state?.error && <div className="alert alert-danger" role="alert">{state.error}</div>}
      {state?.ok && <div className="alert alert-success" role="status">{state.ok}</div>}
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
    </form>
  );
}
