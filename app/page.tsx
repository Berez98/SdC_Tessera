import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../lib/auth/session.ts";
import { LogoutButton } from "./components/auth-forms.tsx";

export const dynamic = "force-dynamic";

export default async function Home() {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <h1 className="text-2xl font-semibold">SdC Tessera</h1>
        <p role="alert" className="text-red-800">{result.message}</p>
        <LogoutButton />
      </main>
    );
  }
  const { profile } = result;
  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-4 px-4 py-4">
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{profile.display_name}</p>
            <p className="break-all text-sm text-slate-600">@{profile.username}</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{profile.role}</span>
          <LogoutButton />
          {profile.role === "admin" && (
            <Link className="link w-full" href="/admin/users">Gestione utenti</Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold">SdC Tessera</h1>
        <p className="mt-3 text-slate-600">Benvenuto nella community.</p>
      </main>
    </>
  );
}
