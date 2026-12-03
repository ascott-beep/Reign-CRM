import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="flex flex-none items-center justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-3.5 w-40" />
        </div>
        <Skeleton className="h-8 w-32" />
      </header>

      <div className="grid grid-cols-12 items-stretch gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="col-span-6 flex flex-col gap-2 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-5 py-4 xl:col-span-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}

        <div className="col-span-12 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-[22px] pb-2.5 pt-[18px] xl:col-span-5">
          <Skeleton className="h-4 w-20" />
          <div className="mt-4 flex flex-col gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        </div>
        <div className="col-span-12 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-[22px] pb-4 pt-[18px] xl:col-span-7">
          <Skeleton className="h-4 w-28" />
          <div className="mt-4 flex flex-col gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </div>

        <div className="col-span-12 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-[22px] pb-4 pt-[18px] xl:col-span-6">
          <Skeleton className="h-4 w-24" />
          <div className="mt-4 flex flex-col gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-3 w-full" />
            ))}
          </div>
        </div>
        <div className="col-span-12 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-[22px] pb-4 pt-[18px] xl:col-span-6">
          <Skeleton className="h-4 w-28" />
          <div className="mt-4 flex flex-col gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
