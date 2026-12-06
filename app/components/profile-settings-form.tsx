"use client";

import { useRouter } from "next/navigation.js";
import { useRef, useState, type FormEvent } from "react";
import { updateOwnProfile } from "../actions/profile.ts";
import type { Profile } from "../../lib/auth/session.ts";
import type { ProfileField } from "../../lib/profile/action-types.ts";
import { compressAvatar, ImageCompressionError } from "../../lib/media/compress-image.ts";
import { getProfileTheme } from "../../lib/profile-themes.ts";
import { createClient } from "../../lib/supabase/client.ts";
import { AvatarUploader } from "./avatar-uploader.tsx";
import { ThemeSelector } from "./theme-selector.tsx";

type Props = {
  profile: Profile;
  avatarUrl: string | null;
};

export function ProfileSettingsForm({ profile, avatarUrl }: Props) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.display_name);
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
        <label htmlFor="settings-display-name">Nome visualizzato</label>
        <input
          className="field"
          id="settings-display-name"
          maxLength={100}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          disabled={busy}
        />
        {fieldErrors.displayName && (
          <p className="mt-1 text-sm text-red-800" role="alert">{fieldErrors.displayName}</p>
        )}
      </div>

      <div>
        <label htmlFor="settings-bio">Bio</label>
        <textarea
          className="field min-h-24 resize-y"
          id="settings-bio"
          maxLength={300}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          disabled={busy}
        />
        <p aria-live="polite" className="mt-1 text-sm text-slate-600">{bioLength}/300</p>
        {fieldErrors.bio && (
          <p className="mt-1 text-sm text-red-800" role="alert">{fieldErrors.bio}</p>
        )}
      </div>

      <div>
        {fieldErrors.themeColor && (
          <p className="mb-2 text-sm text-red-800" role="alert">{fieldErrors.themeColor}</p>
        )}
        <ThemeSelector value={themeColor} onChange={setThemeColor} disabled={busy} />
      </div>

      <div>
        <h2 className="mb-2 font-medium">Avatar</h2>
        {fieldErrors.avatarPath && (
          <p className="mb-2 text-sm text-red-800" role="alert">{fieldErrors.avatarPath}</p>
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

      <dl className="space-y-1 rounded-lg border bg-white p-4 text-sm">
        <div className="flex gap-2">
          <dt className="text-slate-600">Username</dt>
          <dd className="break-all">@{profile.username}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-slate-600">Ruolo</dt>
          <dd>{profile.role}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-slate-600">Gestione</dt>
          <dd>solo un amministratore puo cambiare username e ruolo</dd>
        </div>
      </dl>

      {message && (
        <p aria-live="polite" role={messageIsError ? "alert" : "status"}
          className={messageIsError ? "break-words text-red-800" : "text-green-800"}>
          {message}
        </p>
      )}

      <button className="button" type="submit" disabled={busy}>
        {busy ? "Salvataggio..." : "Salva modifiche"}
      </button>
    </form>
  );
}
