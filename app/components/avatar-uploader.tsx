"use client";

import { useEffect, useState } from "react";
import { Avatar } from "./avatar.tsx";

type Props = {
  currentUrl: string | null;
  name: string;
  themeColor: unknown;
  file: File | null;
  remove: boolean;
  onFile: (file: File | null) => void;
  onRemove: (remove: boolean) => void;
  disabled?: boolean;
};

export function AvatarUploader({
  currentUrl,
  name,
  themeColor,
  file,
  remove,
  onFile,
  onRemove,
  disabled = false,
}: Props) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = remove ? null : previewUrl ?? currentUrl;
  const inputId = `avatar-input-${name.replace(/\s+/g, "-").toLowerCase()}`;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar src={shown} name={name} themeColor={themeColor} size="lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <label className="block" htmlFor={inputId}>
          <span className="font-medium">Nuovo avatar</span>
          <input
            className="field"
            id={inputId}
            type="file"
            accept="image/webp,image/jpeg,image/png,image/*"
            onChange={(event) => {
              onFile(event.target.files?.[0] ?? null);
              onRemove(false);
            }}
            disabled={disabled}
          />
        </label>
        <p className="text-sm text-slate-600">
          Quadrato centrato, massimo 400x400, WebP sotto 512 KB; l'originale puo
          pesare fino a 10 MB.
        </p>
        <button
          className="link"
          type="button"
          onClick={() => {
            onFile(null);
            onRemove(true);
          }}
          disabled={disabled}
        >
          Rimuovi avatar
        </button>
        {file && <p className="text-sm text-slate-600">Anteprima locale; la compressione avviene al salvataggio.</p>}
        {remove && <p className="text-sm text-slate-600">L'avatar verra rimosso al salvataggio.</p>}
      </div>
    </div>
  );
}
