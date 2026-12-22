import { useEffect, useRef } from 'react'

// The phone's Back button closes the top overlay instead of leaving the page. Each open overlay gets one
// history entry with the same URL; closing it any other way takes that entry back out.
const overlays: { close: () => void }[] = []
let pushed = 0 // entries of ours above the page's own
let page = '' // the path they were pushed on
let target: number | null = null // `pushed` once our own history.go lands

function reconcile() {
  if (target !== null) return
  if (pushed && window.location.pathname !== page) reset() // a link inside the overlay left the page
  if (pushed < overlays.length) {
    page = window.location.pathname
    window.history.scrollRestoration = 'manual' // or Back would undo scrolling done under the overlay
    for (; pushed < overlays.length; pushed++) window.history.pushState(window.history.state, '')
  } else if (pushed > overlays.length) {
    target = overlays.length
    window.history.go(target - pushed)
  }
}

function reset() {
  pushed = 0
  window.history.scrollRestoration = 'auto'
}

function onPop() {
  if (!pushed) return
  const own = target !== null
  pushed = target ?? pushed - 1
  target = null
  if (!pushed || window.location.pathname !== page) reset()
  if (own) reconcile() // something may have opened meanwhile
  else while (overlays.length > pushed) overlays.pop()!.close()
}

if (typeof window !== 'undefined') window.addEventListener('popstate', onPop)

/** Register an open overlay; returns its cleanup. */
export function pushOverlay(close: () => void) {
  const overlay = { close }
  overlays.push(overlay)
  // Deferred: StrictMode's mount/unmount/mount then cancels out
  setTimeout(reconcile)
  return () => {
    const i = overlays.indexOf(overlay)
    if (i >= 0) overlays.splice(i, 1)
    setTimeout(reconcile)
  }
}

export function useBackClose(open: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => (open ? pushOverlay(() => latest.current()) : undefined), [open])
}
