import { CalendarDays, FileText, Pencil } from "lucide-react";
import Link from "next/link.js";
import type { Profile } from "../../lib/auth/session.ts";
import { getCardName } from "../../lib/profile/card-name.ts";
import { buildQrSvg } from "../../lib/profile/qr-code.ts";
import { getProfileThemeClasses } from "../../lib/profile-themes.ts";
import { Avatar } from "./avatar.tsx";

const GROUP_NAME = "Riprendiamoci";
const GROUP_LOGO_SRC = "/icons/logo.png";
const QR_ARIA_LABEL = "QR code della tessera";

type MembershipCardProps = {
  profile: Profile;
  avatarUrl: string | null;
  postCount: number;
  isOwner: boolean;
  viewerIsAdmin: boolean;
};

function joinDate(value: string | null) {
  if (value === null) return "Data non disponibile";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    console.error("Profile creation timestamp is invalid");
    return "Data non valida";
  }
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" }).format(date);
}

export function MembershipCard({ profile, avatarUrl, postCount, isOwner, viewerIsAdmin }: MembershipCardProps) {
  const theme = getProfileThemeClasses(profile.theme_color);
  const cardName = getCardName(profile);
  const qr = profile.qr_content ? buildQrSvg(profile.qr_content) : null;
  const showAction = isOwner || viewerIsAdmin;

  return (
    <section
      aria-labelledby="profile-heading"
      className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-6">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-white p-1">
            <img
              alt=""
              aria-hidden="true"
              className="h-full w-full object-contain"
              height={40}
              src={GROUP_LOGO_SRC}
              width={40}
            />
          </span>
          <span className="truncate text-base font-bold tracking-tight text-ink sm:text-lg">{GROUP_NAME}</span>
        </span>
        {profile.role === "admin" && (
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${theme.badge}`}>Admin</span>
        )}
      </div>
      <div aria-hidden="true" className={`h-24 sm:h-28 ${theme.banner}`} />
      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
          <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="lg" />
          {showAction && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isOwner ? (
                <Link className={`button ${theme.button}`} href="/settings/profile">
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Modifica profilo</span>
                </Link>
              ) : (
                <Link className={`button ${theme.button}`} href={`/admin/users/${profile.id}/edit`}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Modifica utente</span>
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {cardName.kind === "split" ? (
            <h1
              aria-labelledby="profile-first-name profile-last-name"
              className="flex flex-wrap gap-x-10 gap-y-3"
              id="profile-heading"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">Nome</span>
                <span className="break-words text-2xl font-bold tracking-tight text-ink" id="profile-first-name">
                  {cardName.firstName}
                </span>
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">Cognome</span>
                <span className="break-words text-2xl font-bold tracking-tight text-ink" id="profile-last-name">
                  {cardName.lastName}
                </span>
              </span>
            </h1>
          ) : (
            <h1 className="break-words text-2xl font-bold tracking-tight text-ink" id="profile-heading">
              {cardName.fullName}
            </h1>
          )}
          <p className="break-all text-sm text-ink-muted">@{profile.username}</p>
          {profile.bio && (
            <p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-ink sm:text-base">
              {profile.bio}
            </p>
          )}
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border-subtle pt-3">
            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt>Membro dal</dt>
                <dd className="font-medium text-ink">{joinDate(profile.created_at)}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt>Post</dt>
                <dd>{postCount}</dd>
              </div>
            </dl>
            {qr && (
              <div className="flex shrink-0 flex-col items-center gap-1.5">
                <div className="rounded-xl border border-border-subtle bg-white p-2.5">
                  <svg
                    aria-label={QR_ARIA_LABEL}
                    className="h-28 w-28 sm:h-32 sm:w-32"
                    role="img"
                    shapeRendering="crispEdges"
                    viewBox={`-4 -4 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
                  >
                    <rect fill="#ffffff" height={qr.viewBoxSize} width={qr.viewBoxSize} x={-4} y={-4} />
                    <path aria-hidden="true" d={qr.path} fill="#000000" />
                  </svg>
                </div>
                <span className="sr-only">Contenuto: {profile.qr_content}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
