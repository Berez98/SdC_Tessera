import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { getAdminPolls, parsePollStatus } from "../../../lib/polls/queries.ts";
import { AdminPollsPanel } from "../../components/admin-polls-panel.tsx";

export const dynamic = "force-dynamic";

type AdminPollsPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

const STATUS_LINKS: Array<{ value: "all" | "open" | "closed"; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "open", label: "Aperti" },
  { value: "closed", label: "Chiusi" },
];

export default async function AdminPollsPage({ searchParams }: AdminPollsPageProps) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }
  const params = (await searchParams) ?? {};
  const status = parsePollStatus(params.stato);
  const result = await getAdminPolls(status);

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div>
        <Link className="link" href="/">Torna alla community</Link>
        <h1 className="mt-4 text-2xl font-semibold">Gestione sondaggi</h1>
      </div>
      <nav aria-label="Filtro dei sondaggi" className="flex flex-wrap gap-2">
        {STATUS_LINKS.map(({ value, label }) => (
          <Link
            key={value}
            href={value === "all" ? "/admin/polls" : `/admin/polls?stato=${value}`}
            aria-current={status === value ? "page" : undefined}
            className={status === value
              ? "inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 py-2 font-medium text-white"
              : "inline-flex min-h-11 items-center rounded-lg border bg-white px-4 py-2 text-slate-700 hover:bg-slate-50"}
          >
            {label}
          </Link>
        ))}
      </nav>
      {result.ok ? (
        <AdminPollsPanel polls={result.data.polls} />
      ) : (
        <section className="rounded-lg border border-red-200 bg-white p-4" aria-label="Errore sondaggi">
          <p role="alert" className="text-red-800">{result.message}</p>
          <Link className="button mt-3" href="/admin/polls">Riprova</Link>
        </section>
      )}
    </main>
  );
}
