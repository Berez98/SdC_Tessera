import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import { getCalendarMonthData } from "../../lib/calendar/queries.ts";
import { getRomeTodayIso, parseDateParam, parseMonthParam } from "../../lib/calendar/validation.ts";
import { signAvatar } from "../../lib/profile/queries.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { AppShell } from "../components/app-shell.tsx";
import { LogoutButton } from "../components/auth-forms.tsx";
import { CalendarView } from "../components/calendar-view.tsx";

export const dynamic = "force-dynamic";

type CalendarPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function CalendarPage({ searchParams }: CalendarPageProps) {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Riprendiamoci</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {result.message}
          </p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const params = (await searchParams) ?? {};
  const monthParam = Array.isArray(params.mese) ? params.mese[0] : params.mese;
  const dayParam = Array.isArray(params.giorno) ? params.giorno[0] : params.giorno;
  const selectedDate = parseDateParam(dayParam);
  const month = parseMonthParam(monthParam ?? (selectedDate ? selectedDate.slice(0, 7) : undefined));

  const calendarResult = await getCalendarMonthData(month);
  const client = await createClient();
  const avatarUrl = await signAvatar(client, result.profile.avatar_path);

  return (
    <AppShell profile={result.profile} avatarUrl={avatarUrl}>
      <CalendarView
        initialMonth={calendarResult.ok ? calendarResult.data.month : month}
        today={calendarResult.ok ? calendarResult.data.today : getRomeTodayIso()}
        initialEvents={calendarResult.ok ? calendarResult.data.events : []}
        initialPendingTies={calendarResult.ok ? calendarResult.data.pendingTiePolls : []}
        initialSelectedDate={selectedDate}
        initialError={calendarResult.ok ? null : calendarResult.message}
        isAdmin={result.profile.role === "admin"}
      />
    </AppShell>
  );
}
