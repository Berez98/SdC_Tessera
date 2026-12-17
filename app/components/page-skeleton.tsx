type Props = {
  variant: "feed" | "calendar";
};

const PULSE = "bg-surface-container motion-safe:animate-pulse";

function SkeletonLine({ className }: { className: string }) {
  return <div className={`${PULSE} ${className}`} />;
}

function FeedSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonLine className="h-8 w-40 rounded-lg" />
      <div className="card space-y-3">
        <div className="flex items-center gap-3">
          <SkeletonLine className="h-12 w-12 shrink-0 rounded-full" />
          <SkeletonLine className="h-10 w-2/3 rounded-xl" />
        </div>
        <SkeletonLine className="h-10 w-full rounded-xl" />
        <SkeletonLine className="h-10 w-1/3 rounded-xl" />
      </div>
      {[0, 1, 2].map((index) => (
        <article className="card space-y-3" key={index}>
          <div className="flex items-center gap-3">
            <SkeletonLine className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <SkeletonLine className="h-4 w-1/2 rounded" />
              <SkeletonLine className="h-3 w-1/4 rounded" />
            </div>
          </div>
          <SkeletonLine className="h-4 w-full rounded" />
          <SkeletonLine className="h-4 w-5/6 rounded" />
          <SkeletonLine className="h-9 w-full rounded-xl" />
        </article>
      ))}
    </div>
  );
}

function CalendarSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <SkeletonLine className="h-8 w-40 rounded-lg" />
        <SkeletonLine className="h-10 w-36 rounded-xl" />
      </div>
      <section className="card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <SkeletonLine className="h-11 w-11 rounded-xl" />
          <SkeletonLine className="h-6 w-40 rounded" />
          <SkeletonLine className="h-11 w-11 rounded-xl" />
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, index) => (
            <SkeletonLine className="h-5 rounded" key={`weekday-${index}`} />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }, (_, index) => (
            <SkeletonLine className="min-h-11 rounded-xl sm:min-h-12" key={`day-${index}`} />
          ))}
        </div>
      </section>
      <div className="card space-y-3">
        <SkeletonLine className="h-5 w-1/2 rounded" />
        <SkeletonLine className="h-4 w-full rounded" />
        <SkeletonLine className="h-4 w-3/4 rounded" />
      </div>
    </div>
  );
}

export function PageSkeleton({ variant }: Props) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" data-skeleton={variant}>
      <p className="sr-only">Caricamento…</p>
      <div aria-hidden="true">
        {variant === "calendar" ? <CalendarSkeleton /> : <FeedSkeleton />}
      </div>
    </div>
  );
}
