import { useEffect, useRef } from 'react'

// The phone's Back button closes the top overlay instead of leaving the page. Each open overlay gets one
// history entry, with the same URL unless the overlay has its own path; closing it any other way takes that
// entry back out. The router isn't told about those paths, so the page stays mounted underneath.
const overlays: { close: () => void; path?: () => string | undefined }[] = []
let pushed = 0 // entries of ours above the page's own
let page = '' // the path they were pushed on
let shown = '' // the overlay path last put in the address bar
let target: number | null = null // `pushed` once our own history.go lands

const address = () => window.location.pathname + window.location.search
const leftPage = () => window.location.pathname !== page && address() !== shown

export function reconcile() {
  if (target !== null) return
  if (pushed && leftPage()) reset() // a link inside the overlay left the page
  if (pushed < overlays.length) {
    if (!pushed) page = window.location.pathname
    window.history.scrollRestoration = 'manual' // or Back would undo scrolling done under the overlay
    for (; pushed < overlays.length; pushed++) window.history.pushState(window.history.state, '')
  } else if (pushed > overlays.length) {
    target = overlays.length
    window.history.go(target - pushed)
    return
  }
  const path = overlays.at(-1)?.path?.()
  if (path && path !== address()) {
    shown = path
    window.history.replaceState(window.history.state, '', path)
  }
}

function reset() {
  pushed = 0
  shown = ''
  window.history.scrollRestoration = 'auto'
}

function onPop(e: PopStateEvent) {
  if (!pushed) return
  const own = target !== null
  pushed = target ?? pushed - 1
  target = null
  if (!pushed || leftPage()) reset()
  else if (window.location.pathname !== page) e.stopImmediatePropagation() // back on an overlay's path: the router would open it as a page
  if (own) reconcile() // something may have opened meanwhile
  else while (overlays.length > pushed) overlays.pop()!.close()
}

if (typeof window !== 'undefined') window.addEventListener('popstate', onPop)

/** Register an open overlay; returns its cleanup. */
export function pushOverlay(close: () => void, path?: () => string | undefined) {
  const overlay = { close, path }
  overlays.push(overlay)
  // Deferred: StrictMode's mount/unmount/mount then cancels out
  setTimeout(reconcile)
  return () => {
    const i = overlays.indexOf(overlay)
    if (i >= 0) overlays.splice(i, 1)
    setTimeout(reconcile)
  }
}

/** `path`: shown in the address bar while this is the top overlay. */
export function useBackClose(open: boolean, close: () => void, path?: string) {
  const latest = useRef({ close, path })
  useEffect(() => { latest.current = { close, path } })
  useEffect(() => (open ? pushOverlay(() => latest.current.close(), () => latest.current.path) : undefined), [open])
  useEffect(() => { if (path) setTimeout(reconcile) }, [path])
}
