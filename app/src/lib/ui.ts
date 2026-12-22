// Shared looks for controls and text. Components built from them are in components/ui.tsx.
// Radius: controls and popovers lg, card tiles xl, dialogs 2xl. Blue marks the primary action, the current page and what's selected.

export const muted = 'text-slate-600 dark:text-[#94a3b8]'
export const accent = 'text-[#2563eb] dark:text-[#60a5fa]'
export const sectionTitle = 'text-sm font-bold text-slate-900 dark:text-white'
export const surface = 'bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]'
export const popover = `${surface} rounded-lg shadow-lg`
export const page = 'px-4 sm:px-6 py-4 sm:py-6'

const control = 'min-h-11 sm:min-h-9 rounded-lg'
const buttonBase = `${control} inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium whitespace-nowrap active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none`
const pressed = 'aria-pressed:border-[#2563eb] aria-pressed:bg-blue-50 aria-pressed:text-blue-700 dark:aria-pressed:border-[#60a5fa] dark:aria-pressed:bg-[#3b82f6]/15 dark:aria-pressed:text-blue-300'

export const button = `${buttonBase} ${surface} text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#25283a] ${pressed}`
export const primaryButton = `${buttonBase} border border-transparent bg-[#2563eb] text-white hover:bg-[#1d4ed8]`
export const textButton = `${buttonBase} ${accent} hover:bg-slate-100 dark:hover:bg-[#25283a]`
export const iconButton = `w-11 h-11 sm:w-9 sm:h-9 shrink-0 inline-flex items-center justify-center rounded-lg ${muted} hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#25283a] transition-colors`
/** On/off choice (set aria-pressed), smaller than a button because many sit together */
export const pill = `${control} shrink-0 inline-flex items-center justify-center gap-1.5 px-3 text-sm sm:text-xs font-medium border border-slate-200 dark:border-[#2e303a] ${muted} hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-[#3e4050] active:scale-95 transition-all ${pressed}`
export const field = `${control} ${surface} px-2 py-1.5 text-base sm:text-sm`
export const menuItem = 'flex items-center gap-2.5 w-full px-3 py-2 min-h-11 sm:min-h-9 text-left text-sm hover:bg-slate-100 dark:hover:bg-[#25283a] disabled:opacity-40 disabled:pointer-events-none'
export const divider = 'my-1 border-t border-slate-200 dark:border-[#2e303a]'

export const PAGES = [
  { path: '/', label: 'Cards', icon: 'grid' },
  { path: '/deck', label: 'Deck', icon: 'deck' },
  { path: '/prices', label: 'Prices', icon: 'trend' },
] as const
