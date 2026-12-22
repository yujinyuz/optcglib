const TABS = [
  { path: '/', label: 'Cards', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { path: '/deck', label: 'Deck', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10' },
  { path: '/prices', label: 'Prices', icon: 'M3 17l6-6 4 4 8-8m0 0h-6m6 0v6' },
]
const FILTER_ICON = 'M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z'

const item = 'relative flex-1 flex flex-col items-center justify-center gap-1 text-xs font-medium text-slate-600 dark:text-[#94a3b8] active:bg-slate-100 dark:active:bg-[#25283a] aria-[current=page]:text-[#2563eb] dark:aria-[current=page]:text-[#60a5fa] aria-[current=page]:font-bold focus-visible:-outline-offset-2 transition-colors touch-manipulation'

const Icon = ({ d }: { d: string }) => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
)

/** Phone navigation. `onFilters` is only passed where there are results to filter. */
export default function TabBar({ pathname, goTo, onFilters, filterCount }: {
  pathname: string
  goTo: (path: string) => void
  onFilters?: () => void
  filterCount: number
}) {
  return (
    <nav aria-label="Main" className="sm:hidden fixed inset-x-0 bottom-0 z-20 h-[var(--tab-bar)] pb-[env(safe-area-inset-bottom)] flex border-t border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e]">
      {TABS.map(({ path, label, icon }) => (
        <button key={path} type="button" className={item} aria-current={pathname === path ? 'page' : undefined} onClick={() => goTo(path)}>
          <Icon d={icon} />
          {label}
        </button>
      ))}
      {onFilters && (
        <button
          type="button"
          className={`${item} border-l border-slate-200 dark:border-[#2e303a]`}
          onClick={onFilters}
          aria-label={filterCount ? `Filters, ${filterCount} active` : 'Filters'}
        >
          <Icon d={FILTER_ICON} />
          Filters
          {filterCount > 0 && (
            <span className="absolute top-1 left-1/2 ml-2 min-w-5 h-5 px-1 rounded-full bg-[#2563eb] text-white text-xs font-bold leading-5 text-center tabular-nums">{filterCount}</span>
          )}
        </button>
      )}
    </nav>
  )
}
