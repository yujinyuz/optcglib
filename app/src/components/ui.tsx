import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBackClose } from '../lib/backClose'
import { useDialogFocus } from '../lib/dialogFocus'
import { prefersReducedMotion } from '../lib/spring'
import { iconButton, muted, popover } from '../lib/ui'

const ICONS = {
  search: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
  close: 'M6 18L18 6M6 6l12 12',
  check: 'M5 13l4 4L19 7',
  minus: 'M6 12h12',
  plus: 'M12 6v12M6 12h12',
  left: 'M15 19l-7-7 7-7',
  right: 'M9 5l7 7-7 7',
  down: 'M19 9l-7 7-7-7',
  swap: 'M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4',
  share: 'M12 15V3m0 0L8 7m4-4l4 4M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6',
  external: 'M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  save: 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2',
  paste: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2M9 5h6',
  fit: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  price: 'M3 12V4a1 1 0 011-1h8l9 9-9 9-9-9zM7.5 7.5h.01',
  bling: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  compact: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  grouped: 'M4 4h8M4 8h4v3H4zM10 8h4v3h-4zM4 15h8M4 19h4v2H4zM10 19h4v2h-4z',
  deck: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
  trend: 'M3 17l6-6 4 4 8-8m0 0h-6m6 0v6',
  filter: 'M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z',
  history: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  refresh: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
  sun: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z',
  moon: 'M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z',
  phone: 'M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z',
  help: 'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  settings: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
}
export type IconName = keyof typeof ICONS

export function Icon({ name, size = 'w-4 h-4', className = '' }: { name: IconName; size?: string; className?: string }) {
  return (
    <svg className={`${size} shrink-0 ${className}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[name]} />
    </svg>
  )
}

/** Pass `onClear` while there is text to clear. */
export function SearchField({ onClear, busy, ...input }: Omit<ComponentProps<'input'>, 'type' | 'className'> & { onClear?: () => void; busy?: boolean }) {
  return (
    <div className="relative">
      <Icon name={busy ? 'refresh' : 'search'} className={`absolute left-3 inset-y-0 my-auto pointer-events-none ${muted} ${busy ? 'animate-spin' : ''}`} />
      <input
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} // hides the phone keyboard
        className="w-full h-11 sm:h-9 pl-9 pr-11 text-base sm:text-sm rounded-lg text-slate-900 dark:text-white bg-white dark:bg-[#1a1d2e] placeholder-slate-500 dark:placeholder-[#94a3b8] border border-slate-300 dark:border-[#3a3d4a] focus:outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/40 transition-colors"
        {...input}
      />
      {onClear && (
        <button
          type="button"
          className={`absolute right-0 inset-y-0 w-11 sm:w-9 flex items-center justify-center rounded-lg ${muted} hover:text-slate-900 dark:hover:text-white`}
          onClick={(e) => { e.currentTarget.parentElement!.querySelector('input')!.focus(); onClear() }}
          aria-label="Clear search"
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange, className = '' }: {
  label: string
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <span className={`inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#25283a] text-sm font-medium ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          aria-label={o.title}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`grow inline-flex items-center justify-center gap-1 sm:gap-1.5 min-w-11 px-1 sm:px-2.5 h-10 sm:h-8 rounded-md transition-colors ${value === o.value ? 'bg-white dark:bg-[#0f1117] shadow-sm text-slate-900 dark:text-white' : `${muted} hover:text-slate-900 dark:hover:text-white`}`}
        >
          {o.label}
        </button>
      ))}
    </span>
  )
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 shrink-0 rounded-full transition-colors after:absolute after:-inset-2.5 ${checked ? 'bg-[#2563eb]' : 'bg-slate-300 dark:bg-[#3a3d4a]'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

const stepButton = 'flex-1 min-w-0 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-[#2e303a] active:bg-slate-300 dark:active:bg-[#3a3d4a] focus-visible:-outline-offset-2 transition-colors'

/** -/+ around a count; `name` is the card being counted. */
export function Stepper({ name, onChange, className = '', children }: { name: string; onChange: (delta: number) => void; className?: string; children: ReactNode }) {
  return (
    <div className={`flex items-stretch h-11 sm:h-8 rounded-lg overflow-hidden bg-slate-100 dark:bg-[#25283a] touch-manipulation ${className}`} role="group" aria-label={`Copies of ${name}`}>
      <button type="button" className={stepButton} onClick={() => onChange(-1)} aria-label={`Remove one ${name}`}><Icon name="minus" /></button>
      <span className="min-w-6 self-center truncate text-center text-sm font-bold tabular-nums">{children}</span>
      <button type="button" className={stepButton} onClick={() => onChange(1)} aria-label={`Add one ${name}`}><Icon name="plus" /></button>
    </div>
  )
}

/** Button that opens a popover; a tap outside or Escape closes it. */
export function Menu({ label, icon, buttonClass, className, children }: {
  label: string
  icon: IconName
  buttonClass: string
  className: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  return (
    <div
      className="relative"
      ref={ref}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); ref.current?.querySelector('button')?.focus() } }}
    >
      <button type="button" className={buttonClass} aria-label={label} title={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><Icon name={icon} /></button>
      {open && (
        <div id={id} className={`absolute right-0 top-full z-30 mt-1 py-1 origin-top-right animate-[menuInSpring_150ms_var(--ease-out-quart)] max-h-[calc(100vh-4rem)] overflow-y-auto ${popover} ${className}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/** Dialog: a sheet from the bottom edge on phones, centered from sm up. */
export function Modal({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const [closing, setClosing] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()

  const close = useCallback(() => {
    setClosing(true)
    setTimeout(() => { setClosing(false); onClose() }, prefersReducedMotion() ? 0 : 180) // just before the 200ms exit ends
  }, [onClose])
  useBackClose(isOpen, close)
  useDialogFocus(ref, isOpen)

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      // Only the top dialog: one can open from another
      if (e.key === 'Escape' && [...document.querySelectorAll('[role=dialog]')].at(-1) === ref.current) close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isOpen, close])

  useEffect(() => {
    if (!isOpen) return
    const { overflow, paddingRight } = document.body.style
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbar) document.body.style.paddingRight = `${scrollbar}px`
    return () => { Object.assign(document.body.style, { overflow, paddingRight }) }
  }, [isOpen])

  if (!isOpen) return null

  return (
    <div
      ref={ref}
      role="dialog"
      tabIndex={-1}
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={close}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 outline-none ${closing ? 'animate-[modalOverlayOut_200ms_var(--ease-out-quart)_forwards]' : 'animate-[modalOverlayIn_150ms_var(--ease-out-quart)]'}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[85vh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#1a1d2e] shadow-2xl ${
          closing
            ? 'animate-[sheetOut_200ms_var(--ease-out-quart)_forwards] sm:animate-[modalContentOutSpring_200ms_var(--ease-out-quart)_forwards]'
            : 'animate-[sheetIn_250ms_var(--ease-out-quart)] sm:animate-[modalContentInSpring_250ms_var(--ease-out-quart)]'
        }`}
      >
        <div className="shrink-0 flex items-center justify-between gap-3 pl-4 pr-2 sm:pl-6 sm:pr-4 py-2 sm:py-3 border-b border-slate-200 dark:border-[#2e303a]">
          <h2 id={titleId} className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={close} className={iconButton} aria-label="Close"><Icon name="close" /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 sm:px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  )
}

export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className={`space-y-3 text-sm leading-relaxed ${muted}`}>
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5">
          <span aria-hidden="true" className="shrink-0 w-5 h-5 mt-0.5 rounded-full bg-[#2563eb] text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
          <div className="min-w-0">{item}</div>
        </li>
      ))}
    </ol>
  )
}

/** Shown in #toasts (index.html), which stacks them clear of the tab bar and announces them. */
export function Toast({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return createPortal(
    <div className="pointer-events-auto max-w-full flex items-center gap-3 px-4 min-h-11 rounded-lg shadow-lg text-sm font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 animate-[fadeInUp_200ms_var(--ease-out-quart)]">
      {children}
      {onDismiss && <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-mr-4 w-11 h-11 shrink-0 flex items-center justify-center opacity-70 hover:opacity-100"><Icon name="close" /></button>}
    </div>,
    document.getElementById('toasts')!,
  )
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className={`py-12 text-center text-sm ${muted}`}>
      <p>{children}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Loading({ label }: { label: string }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}>
      <Icon name="refresh" className="animate-spin" />{label}
    </div>
  )
}
