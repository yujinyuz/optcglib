export default function SkeletonCard() {
  return (
    <div className="flex flex-col rounded-xl overflow-hidden bg-white dark:bg-[#1a1d2e] shadow-md shadow-black/5 dark:shadow-white/5">
      <div className="aspect-[5/7] w-full bg-slate-200 dark:bg-[#2e303a] skeleton-shimmer" />
      <div className="flex min-h-13 flex-col justify-center gap-1.5 px-2.5">
        <div className="h-3 w-3/4 bg-slate-200 dark:bg-[#2e303a] rounded skeleton-shimmer" />
        <div className="h-2.5 w-1/2 bg-slate-200 dark:bg-[#2e303a] rounded skeleton-shimmer" />
      </div>
    </div>
  )
}
