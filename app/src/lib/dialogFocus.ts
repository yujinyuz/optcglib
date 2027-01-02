import { useEffect, type RefObject } from 'react'

/** Moves keyboard focus into an open dialog, keeps Tab inside it, and gives focus back on close. */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open = true) {
  useEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    const before = document.activeElement
    dialog.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      // Only the top dialog: one can open from another
      if (e.key !== 'Tab' || [...document.querySelectorAll('[role=dialog]')].at(-1) !== dialog) return
      const items = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input, select, summary')].filter((el) => el.getClientRects().length)
      const at = items.indexOf(document.activeElement as HTMLElement)
      // -1: on the dialog itself, or what had focus is gone
      if (at > 0 && at < items.length - 1) return
      if (at === (e.shiftKey ? items.length - 1 : 0) && items.length > 1) return
      e.preventDefault()
      items.at(e.shiftKey ? -1 : 0)?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Not a text field: that would bring back the phone keyboard and the recent searches
      if (before instanceof HTMLElement && !(before instanceof HTMLInputElement)) before.focus({ preventScroll: true })
    }
  }, [ref, open])
}
