"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

export type ActionMenuItem = {
  label: string;
  onSelect: () => void;
  variant?: "default" | "danger";
  disabled?: boolean;
};

type Props = {
  items: ActionMenuItem[];
  disabled?: boolean;
  label?: string;
};

export function ActionMenu({ items, disabled = false, label = "Azioni" }: Props) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function toggleMenu() {
    if (!open && triggerRef.current && typeof window !== "undefined") {
      const rect = triggerRef.current.getBoundingClientRect();
      const estimatedMenuHeight = Math.max(items.length * 48 + 16, 120);
      const bottomSafeZone = window.innerHeight - 80;
      setOpenUpward(rect.bottom + estimatedMenuHeight > bottomSafeZone);
    }
    setOpen((current) => !current);
  }

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggleMenu}
        disabled={disabled}
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>

      <div
        id={menuId}
        role="menu"
        hidden={!open}
        className={`absolute right-0 z-20 flex min-w-44 flex-col gap-1 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-lg ${
          openUpward ? "bottom-full mb-1" : "mt-1"
        }`}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.variant === "danger"
              ? "flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/50"
              : "flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"}
            disabled={disabled || item.disabled}
            onClick={() => {
              setOpen(false);
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
