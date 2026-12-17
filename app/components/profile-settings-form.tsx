"use client";

import { useRouter } from "next/navigation.js";
import { useRef, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { updateOwnProfile } from "../actions/profile.ts";
import type { Profile } from "../../lib/auth/session.ts";
import type { ProfileField } from "../../lib/profile/action-types.ts";
import { compressAvatar, ImageCompressionError } from "../../lib/media/compress-image.ts";
import { getProfileTheme } from "../../lib/profile-themes.ts";
import { createClient } from "../../lib/supabase/client.ts";
import { AvatarUploader } from "./avatar-uploader.tsx";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { ThemeSelector } from "./theme-selector.tsx";

type Props = {
  profile: Profile;
  avatarUrl: string | null;
};

export function ProfileSettingsForm({ profile, avatarUrl }: Props) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [firstName, setFirstName] = useState(profile.first_name ?? "");
  const [lastName, setLastName] = useState(profile.last_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [themeColor, setThemeColor] = useState(getProfileTheme(profile.theme_color));
  const [file, setFile] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const busyRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const bioLength = Array.from(bio).length;

  async function discardUpload(path: string) {
    const { error } = await createClient().storage.from("avatars").remove([path]);
    if (error) console.error("Avatar rollback failed", { code: error.name });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    setFieldErrors({});
    let uploadedPath: string | null = null;
    try {
      if (file) {
        const compressed = await compressAvatar(file);
        uploadedPath = `${profile.id}/${crypto.randomUUID()}.webp`;
        const { error } = await createClient()
          .storage
          .from("avatars")
          .upload(uploadedPath, compressed, {
            contentType: "image/webp",
            cacheControl: "3600",
            upsert: false,
          });
        if (error) {
          console.error("Avatar upload failed", { code: error.name });
          uploadedPath = null;
          setMessage("Impossibile caricare l'avatar. Riprova.");
          setMessageIsError(true);
          return;
        }
      }

      const result = await updateOwnProfile({
        displayName,
        firstName: firstName.trim() || null,
        lastName: lastName.trim() || null,
        bio,
        themeColor,
        avatarPath: uploadedPath,
        removeAvatar: !file && removeAvatar,
      });
      if (!result.ok) {
        if (uploadedPath) void discardUpload(uploadedPath);
        setFieldErrors(result.fieldErrors ?? {});
        setMessage(result.message);
        setMessageIsError(result.code !== "partial");
        if (result.code === "partial") {
          setFile(null);
          setRemoveAvatar(false);
          if (fileInput.current) fileInput.current.value = "";
          router.refresh();
        }
        return;
      }

      setMessage(result.message);
      setFile(null);
      setRemoveAvatar(false);
      if (fileInput.current) fileInput.current.value = "";
      router.refresh();
    } catch (error) {
      if (uploadedPath) void discardUpload(uploadedPath);
      setMessage(error instanceof ImageCompressionError
        ? error.message
        : "Impossibile salvare il profilo. Riprova.");
      setMessageIsError(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={submit}>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="settings-display-name">Nome visualizzato</label>
        <input
          className="field"
          id="settings-display-name"
          maxLength={100}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          disabled={busy}
        />
        {fieldErrors.displayName && (
          <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.displayName}</p>
        )}
      </div>

      <div className="space-y-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="font-label text-label-lg text-on-surface" htmlFor="settings-first-name">Nome</label>
            <input
              autoComplete="given-name"
              className="field"
              id="settings-first-name"
              maxLength={60}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              disabled={busy}
            />
            {fieldErrors.firstName && (
              <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.firstName}</p>
            )}
          </div>
          <div>
            <label className="font-label text-label-lg text-on-surface" htmlFor="settings-last-name">Cognome</label>
            <input
              autoComplete="family-name"
              className="field"
              id="settings-last-name"
              maxLength={60}
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
              disabled={busy}
            />
            {fieldErrors.lastName && (
              <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.lastName}</p>
            )}
          </div>
        </div>
        <p className="font-body text-label-sm text-on-surface-variant">
          Se compili entrambi, sulla tessera compaiono al posto del nome visualizzato.
        </p>
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="settings-bio">Bio</label>
        <AutoResizeTextarea
          className="field min-h-24"
          id="settings-bio"
          maxLength={300}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          disabled={busy}
        />
        <p aria-live="polite" className="mt-1 text-right font-body text-label-sm text-on-surface-variant">{bioLength}/300</p>
        {fieldErrors.bio && (
          <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.bio}</p>
        )}
      </div>

      <div>
        {fieldErrors.themeColor && (
          <p className="mb-2 font-body text-body-md text-on-error" role="alert">{fieldErrors.themeColor}</p>
        )}
        <ThemeSelector value={themeColor} onChange={setThemeColor} disabled={busy} />
      </div>

      <div>
        <h2 className="mb-2 font-label text-label-lg text-on-surface">Avatar</h2>
        {fieldErrors.avatarPath && (
          <p className="mb-2 font-body text-body-md text-on-error" role="alert">{fieldErrors.avatarPath}</p>
        )}
        <AvatarUploader
          currentUrl={avatarUrl}
          name={profile.display_name}
          themeColor={profile.theme_color}
          file={file}
          remove={removeAvatar}
          onFile={setFile}
          onRemove={setRemoveAvatar}
          disabled={busy}
        />
      </div>

      <dl className="space-y-1.5 rounded-md border border-outline-variant bg-surface-container p-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <dt className="text-on-surface-variant">Username</dt>
          <dd className="break-all font-medium text-on-surface">@{profile.username}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-on-surface-variant">Ruolo</dt>
          <dd className="font-medium text-on-surface">{profile.role}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-on-surface-variant">Gestione</dt>
          <dd className="text-on-surface-variant">solo un amministratore puo cambiare username e ruolo</dd>
        </div>
      </dl>

      {message && (
        <p
          aria-live="polite"
          role={messageIsError ? "alert" : "status"}
          className={messageIsError
            ? "break-words font-body text-body-md font-medium text-on-error"
            : "text-sm font-medium text-on-success-container"}
        >
          {message}
        </p>
      )}

      <button className="button w-full sm:w-auto" type="submit" disabled={busy}>
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? "Salvataggio..." : "Salva modifiche"}</span>
      </button>
    </form>
  );
}
