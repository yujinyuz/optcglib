import { PAGES } from '../lib/ui'
import { Icon } from './ui'

const item = 'relative flex-1 flex flex-col items-center justify-center gap-1 text-xs font-medium text-slate-600 dark:text-[#94a3b8] active:bg-slate-100 dark:active:bg-[#25283a] aria-[current=page]:text-[#2563eb] dark:aria-[current=page]:text-[#60a5fa] aria-[current=page]:font-bold focus-visible:-outline-offset-2 transition-colors touch-manipulation'

/** Phone navigation. `onFilters` is only passed where there are results to filter. */
export default function TabBar({ pathname, goTo, onFilters, filterCount }: {
  pathname: string
  goTo: (path: string) => void
  onFilters?: () => void
  filterCount: number
}) {
  return (
    <nav aria-label="Main" className="sm:hidden fixed inset-x-0 bottom-0 z-20 h-[var(--tab-bar)] pb-[env(safe-area-inset-bottom)] flex border-t border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e]">
      {PAGES.map(({ path, label, icon }) => (
        <button key={path} type="button" className={item} aria-current={pathname === path ? 'page' : undefined} onClick={() => goTo(path)}>
          <Icon name={icon} size="w-5 h-5" />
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
          <Icon name="filter" size="w-5 h-5" />
          Filters
          {filterCount > 0 && (
            <span className="absolute top-1 left-1/2 ml-2 min-w-5 h-5 px-1 rounded-full bg-[#2563eb] text-white text-xs font-bold leading-5 text-center tabular-nums">{filterCount}</span>
          )}
        </button>
      )}
    </nav>
  )
}
