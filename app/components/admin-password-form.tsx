"use client";

import { useRef, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { updateUserPasswordAsAdmin } from "../actions/admin.ts";
import type { UserField } from "../../lib/auth/types.ts";

type Props = {
  userId: string;
};

export function AdminPasswordForm({ userId }: Props) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<UserField, string>>>({});
  const busyRef = useRef(false);
  const errorFor = (name: UserField) => fieldErrors[name];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    setFieldErrors({});
    try {
      const result = await updateUserPasswordAsAdmin(userId, { newPassword, confirmPassword });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setMessage(result.message);
        setMessageIsError(true);
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setMessage(result.message);
    } catch {
      setMessage("Impossibile aggiornare la password. Riprova.");
      setMessageIsError(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="admin-password-heading" className="card space-y-4">
      <div className="space-y-1">
        <h2 id="admin-password-heading" className="font-headline text-headline-md text-on-surface">Password</h2>
        <p className="font-body text-body-md text-on-surface-variant">
          Imposta una nuova password per l&apos;utente e comunicala con un canale
          sicuro: non viene inviata alcuna email.
        </p>
      </div>
      <form className="space-y-4" onSubmit={submit}>
        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="admin-password-new">Nuova password</label>
          <input
            className="field"
            id="admin-password-new"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            disabled={busy}
            aria-invalid={!!errorFor("newPassword")}
            aria-describedby={errorFor("newPassword") ? "error-admin-password-new" : undefined}
          />
          {errorFor("newPassword") && (
            <p className="mt-1 font-body text-body-md text-on-error" role="alert" id="error-admin-password-new">
              {errorFor("newPassword")}
            </p>
          )}
        </div>
        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="admin-password-confirm">Conferma nuova password</label>
          <input
            className="field"
            id="admin-password-confirm"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            disabled={busy}
            aria-invalid={!!errorFor("confirmPassword")}
            aria-describedby={errorFor("confirmPassword") ? "error-admin-password-confirm" : undefined}
          />
          {errorFor("confirmPassword") && (
            <p className="mt-1 font-body text-body-md text-on-error" role="alert" id="error-admin-password-confirm">
              {errorFor("confirmPassword")}
            </p>
          )}
        </div>
        {message && (
          <p
            aria-live="polite"
            role={messageIsError ? "alert" : "status"}
            className={messageIsError
              ? "font-body text-body-md font-medium text-on-error"
              : "text-sm font-medium text-on-success-container"}
          >
            {message}
          </p>
        )}
        <button className="button w-full sm:w-auto" type="submit" disabled={busy}>
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Aggiornamento..." : "Aggiorna password"}</span>
        </button>
      </form>
    </section>
  );
}
