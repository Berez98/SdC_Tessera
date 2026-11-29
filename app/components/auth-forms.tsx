"use client";

import { useActionState, useEffect, useRef } from "react";
import { submitSignIn, submitSignOut } from "../actions/auth";
import { submitCreateUser } from "../actions/admin";
import type { FormState, UserField } from "../../lib/auth/types";

function Feedback({ state }: { state: FormState }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} aria-live="polite"
      className={state.ok ? "mt-3 text-sm text-green-800" : "mt-3 text-sm text-red-800"}>
      {state.message}
    </p>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(submitSignIn, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="login-email">Email</label>
        <input className="field" id="login-email" name="email" type="email"
          autoComplete="username" required maxLength={254} />
      </div>
      <div>
        <label htmlFor="login-password">Password</label>
        <input className="field" id="login-password" name="password" type="password"
          autoComplete="current-password" required />
      </div>
      <button className="button w-full" type="submit" disabled={pending}>
        {pending ? "Accesso in corso..." : "Accedi"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function LogoutButton() {
  const [state, action, pending] = useActionState<FormState, FormData>(submitSignOut, null);
  return (
    <form action={action}>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Uscita in corso..." : "Esci"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

const fields = [
  { name: "email", label: "Email", type: "email", maxLength: 254 },
  { name: "password", label: "Password", type: "password", maxLength: 128 },
  { name: "username", label: "Username", type: "text", maxLength: 32 },
  { name: "displayName", label: "Nome visualizzato", type: "text", maxLength: 100 },
] as const;

export function CreateUserForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(submitCreateUser, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  const errorFor = (name: UserField) => state && !state.ok ? state.fieldErrors?.[name] : undefined;

  return (
    <form ref={form} action={action} className="space-y-4">
      {fields.map((field) => (
        <div key={field.name}>
          <label htmlFor={`create-${field.name}`}>{field.label}</label>
          <input className="field" id={`create-${field.name}`} name={field.name}
            type={field.type} maxLength={field.maxLength} required
            minLength={field.name === "password" ? 8 : undefined}
            pattern={field.name === "username" ? "[a-z0-9_]+" : undefined}
            autoComplete={field.name === "password" ? "new-password" : "off"}
            aria-invalid={!!errorFor(field.name)}
            aria-describedby={errorFor(field.name) ? `error-${field.name}` : undefined} />
          {errorFor(field.name) && (
            <p className="mt-1 text-sm text-red-800" id={`error-${field.name}`}>{errorFor(field.name)}</p>
          )}
        </div>
      ))}
      <div>
        <label htmlFor="create-role">Ruolo</label>
        <select className="field" id="create-role" name="role" defaultValue="user" required
          aria-invalid={!!errorFor("role")}
          aria-describedby={errorFor("role") ? "error-role" : undefined}>
          <option value="user">user</option>
          <option value="admin">admin</option>
        </select>
        {errorFor("role") && (
          <p className="mt-1 text-sm text-red-800" id="error-role">{errorFor("role")}</p>
        )}
      </div>
      <button className="button w-full" type="submit" disabled={pending}>
        {pending ? "Creazione in corso..." : "Crea utente"}
      </button>
      <Feedback state={state} />
    </form>
  );
}
