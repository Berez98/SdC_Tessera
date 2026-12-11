"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type InputEvent,
  type Ref,
  type TextareaHTMLAttributes,
} from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  maxHeightPx?: number;
  ref?: Ref<HTMLTextAreaElement>;
};

const DEFAULT_MAX_HEIGHT_PX = 480;
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function syncTextareaHeight(
  el: HTMLTextAreaElement,
  maxHeightPx = DEFAULT_MAX_HEIGHT_PX,
): void {
  if (el.offsetParent === null || el.clientWidth === 0) return;

  el.style.height = "auto";
  const borderY = Math.max(0, el.offsetHeight - el.clientHeight);
  const nextHeight = el.scrollHeight + borderY;
  if (nextHeight > maxHeightPx) {
    el.style.height = `${maxHeightPx}px`;
    el.style.overflowY = "auto";
  } else {
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = "hidden";
  }
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref && typeof ref === "object") {
    (ref as { current: T | null }).current = value;
  }
}

export function AutoResizeTextarea({
  className,
  maxHeightPx = DEFAULT_MAX_HEIGHT_PX,
  onInput,
  ref,
  value,
  defaultValue,
  ...rest
}: Props) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  const sync = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    syncTextareaHeight(el, maxHeightPx);
  }, [maxHeightPx]);

  useIsomorphicLayoutEffect(() => {
    sync();
  }, [sync, value, defaultValue]);

  useEffect(() => {
    const el = innerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      sync();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sync]);

  function handleInput(event: InputEvent<HTMLTextAreaElement>) {
    syncTextareaHeight(event.currentTarget, maxHeightPx);
    onInput?.(event);
  }

  return (
    <textarea
      {...rest}
      ref={setRefs}
      value={value}
      defaultValue={defaultValue}
      onInput={handleInput}
      className={className ? `resize-none ${className}` : "resize-none"}
    />
  );
}
