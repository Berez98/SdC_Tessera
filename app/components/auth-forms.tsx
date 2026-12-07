"use client";

import { useActionState, useEffect, useRef } from "react";
import { LogOut, UserPlus } from "lucide-react";
import { submitSignIn, submitSignOut } from "../actions/auth";
import { submitCreateUser } from "../actions/admin";
import type { FormState, UserField } from "../../lib/auth/types";

function Feedback({ state }: { state: FormState }) {
  if (!state) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      aria-live="polite"
      className={state.ok
        ? "mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        : "mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"}
    >
      {state.message}
    </p>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(submitSignIn, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="login-email">Email</label>
        <input
          className="field"
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="nome@esempio.it"
          required
          maxLength={254}
        />
      </div>
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="login-password">Password</label>
        <input
          className="field"
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          required
        />
      </div>
      <button className="button w-full" type="submit" disabled={pending}>
        {pending ? "Accesso in corso..." : "Accedi"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function LogoutButton({
  compact = false,
  variant,
}: {
  compact?: boolean;
  variant?: "default" | "compact" | "menuitem";
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitSignOut, null);
  const resolvedVariant = variant ?? (compact ? "compact" : "default");
  const label = pending ? "Uscita in corso..." : "Esci";

  if (resolvedVariant === "menuitem") {
    return (
      <form action={action} className="w-full">
        <button
          role="menuitem"
          className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
          type="submit"
          disabled={pending}
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </button>
        <Feedback state={state} />
      </form>
    );
  }

  const isCompact = resolvedVariant === "compact";
  return (
    <form action={action}>
      <button
        className={isCompact ? "button-ghost min-w-11 px-2.5 sm:px-3" : "button-secondary"}
        type="submit"
        disabled={pending}
        aria-label={isCompact ? label : undefined}
        title={isCompact ? label : undefined}
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className={isCompact ? "hidden sm:inline" : ""}>{label}</span>
      </button>
      {!isCompact && <Feedback state={state} />}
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
          <label className="text-sm font-medium text-ink" htmlFor={`create-${field.name}`}>{field.label}</label>
          <input
            className="field"
            id={`create-${field.name}`}
            name={field.name}
            type={field.type}
            maxLength={field.maxLength}
            required
            minLength={field.name === "password" ? 8 : undefined}
            pattern={field.name === "username" ? "[a-z0-9_]+" : undefined}
            autoComplete={field.name === "password" ? "new-password" : "off"}
            aria-invalid={!!errorFor(field.name)}
            aria-describedby={errorFor(field.name) ? `error-${field.name}` : undefined}
          />
          {errorFor(field.name) && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400" id={`error-${field.name}`}>
              {errorFor(field.name)}
            </p>
          )}
        </div>
      ))}
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="create-role">Ruolo</label>
        <select
          className="field"
          id="create-role"
          name="role"
          defaultValue="user"
          required
          aria-invalid={!!errorFor("role")}
          aria-describedby={errorFor("role") ? "error-role" : undefined}
        >
          <option value="user">user</option>
          <option value="admin">admin</option>
        </select>
        {errorFor("role") && (
          <p className="mt-1 text-sm text-red-700 dark:text-red-400" id="error-role">
            {errorFor("role")}
          </p>
        )}
      </div>
      <button className="button w-full" type="submit" disabled={pending}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        <span>{pending ? "Creazione in corso..." : "Crea utente"}</span>
      </button>
      <Feedback state={state} />
    </form>
  );
}
