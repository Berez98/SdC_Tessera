"use client";

import { useRef, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { changeOwnPassword } from "../actions/auth.ts";
import type { UserField } from "../../lib/auth/types.ts";

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<UserField, string>>>({});
  const busyRef = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    setFieldErrors({});
    try {
      const result = await changeOwnPassword({ currentPassword, newPassword, confirmPassword });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setMessage(result.message);
        setMessageIsError(true);
        return;
      }
      setCurrentPassword("");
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

  const errorFor = (name: UserField) => fieldErrors[name];

  return (
    <section aria-labelledby="password-settings-heading" className="card space-y-4">
      <div className="space-y-1">
        <h2 id="password-settings-heading" className="text-lg font-semibold text-ink">Password</h2>
        <p className="text-sm text-ink-muted">
          Scegli una password di 8-128 caratteri, diversa da quella attuale.
        </p>
      </div>
      <form className="space-y-4" onSubmit={submit}>
        <div>
          <label className="text-sm font-medium text-ink" htmlFor="password-current">Password attuale</label>
          <input
            className="field"
            id="password-current"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            disabled={busy}
            aria-invalid={!!errorFor("currentPassword")}
            aria-describedby={errorFor("currentPassword") ? "error-password-current" : undefined}
          />
          {errorFor("currentPassword") && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400" role="alert" id="error-password-current">
              {errorFor("currentPassword")}
            </p>
          )}
        </div>
        <div>
          <label className="text-sm font-medium text-ink" htmlFor="password-new">Nuova password</label>
          <input
            className="field"
            id="password-new"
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
            aria-describedby={errorFor("newPassword") ? "error-password-new" : undefined}
          />
          {errorFor("newPassword") && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400" role="alert" id="error-password-new">
              {errorFor("newPassword")}
            </p>
          )}
        </div>
        <div>
          <label className="text-sm font-medium text-ink" htmlFor="password-confirm">Conferma nuova password</label>
          <input
            className="field"
            id="password-confirm"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            disabled={busy}
            aria-invalid={!!errorFor("confirmPassword")}
            aria-describedby={errorFor("confirmPassword") ? "error-password-confirm" : undefined}
          />
          {errorFor("confirmPassword") && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400" role="alert" id="error-password-confirm">
              {errorFor("confirmPassword")}
            </p>
          )}
        </div>
        {message && (
          <p
            aria-live="polite"
            role={messageIsError ? "alert" : "status"}
            className={messageIsError
              ? "text-sm font-medium text-red-700 dark:text-red-400"
              : "text-sm font-medium text-emerald-700 dark:text-emerald-400"}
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
