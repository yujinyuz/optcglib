import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '../store'
import { queryImageUrlsBySets, queryAllSetImageUrls } from '../db'
import { getExternalImageUrl } from '../utils'
import { cachedImageUrls, dropFailedImages, loadImage } from '../lib/imageCache'
import { button, muted, pill, primaryButton, sectionTitle, textButton } from '../lib/ui'
import { Icon, Modal } from './ui'

/* ── Component ───────────────────────────────────────────────── */

interface ImageCacheModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function ImageCacheModal({ isOpen, onClose }: ImageCacheModalProps) {
  const sets = useAppStore((state) => state.sets)
  const [selectedSets, setSelectedSets] = useState<string[]>([])
  const [cacheInfo, setCacheInfo] = useState<number | null>(null)
  const [progress, setProgress] = useState<{ total: number; done: number; failed: number } | null>(null)
  const [caching, setCaching] = useState(false)
  const [setStatus, setSetStatus] = useState<Record<string, { total: number; cached: number }>>({})

  // Fresh state each time it opens (reset during render, not in an effect)
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setProgress(null)
      setCaching(false)
    }
  }
  const abortRef = useRef(false)

  const handleClose = useCallback(() => {
    abortRef.current = true
    onClose()
  }, [onClose])

  const refreshSetStatus = useCallback(async () => {
    const [allUrls, cachedSet] = await Promise.all([
      queryAllSetImageUrls(useAppStore.getState().imageLanguage),
      cachedImageUrls(),
    ]);
    const next: Record<string, { total: number; cached: number }> = {};
    for (const [set, urls] of Object.entries(allUrls)) {
      const proxyUrls = urls.map(getExternalImageUrl);
      const cached = proxyUrls.filter((u) => cachedSet.has(u)).length;
      next[set] = { total: proxyUrls.length, cached };
    }
    setSetStatus(next);
  }, []);

  // Refresh cache info and set status on open
  useEffect(() => {
    if (!isOpen) return
    abortRef.current = false
    Promise.all([
      cachedImageUrls().then((u) => setCacheInfo(u.size)),
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sets state only after its awaits
      refreshSetStatus(),
    ])
  }, [isOpen, refreshSetStatus])

  const handleStartCaching = useCallback(async () => {
    if (selectedSets.length === 0 || caching) return
    setCaching(true)
    setProgress(null)
    abortRef.current = false
    const failedUrls: string[] = []
    let proxyUrls: string[] = []

    try {
      const rawUrls = await queryImageUrlsBySets(selectedSets, useAppStore.getState().imageLanguage)
      if (abortRef.current) return

      proxyUrls = rawUrls.map(getExternalImageUrl)
      if (!proxyUrls.length) {
        setProgress({ total: 0, done: 0, failed: 0 })
        return
      }

      const total = proxyUrls.length
      let done = 0
      const BATCH_SIZE = 5

      setProgress({ total, done: 0, failed: 0 })

      for (let i = 0; i < proxyUrls.length; i += BATCH_SIZE) {
        if (abortRef.current) break
        const batch = proxyUrls.slice(i, i + BATCH_SIZE)
        await Promise.all(batch.map(async (url) => { if (!(await loadImage(url))) failedUrls.push(url) }))
        if (abortRef.current) break
        done = Math.min(i + BATCH_SIZE, total)
        setProgress({ total, done, failed: failedUrls.length })
      }
    } catch {
      // error during caching
    } finally {
      await dropFailedImages(failedUrls).catch(() => {})
      const [urls] = await Promise.all([
        cachedImageUrls(),
        refreshSetStatus(),
      ])
      setCacheInfo(urls.size)
      // An image can load without being stored (no service worker yet, storage full), so count what is really there
      if (!abortRef.current) setProgress({ total: proxyUrls.length, done: proxyUrls.length, failed: proxyUrls.filter((u) => !urls.has(u)).length })
      setCaching(false)
    }
  }, [selectedSets, caching, refreshSetStatus])

  const handleClearCache = useCallback(async () => {
    if (caching) return
    if (!('caches' in window)) return
    if (!window.confirm('Delete all saved card images? You would have to download them again.')) return

    const allNames = await caches.keys()
    for (const name of allNames) {
      const cache = await caches.open(name)
      const reqs = await cache.keys()
      const serveproxyReqs = reqs.filter((r) => r.url.includes('serveproxy.com'))
      if (serveproxyReqs.length > 0) {
        await Promise.all(serveproxyReqs.map((req) => cache.delete(req)))
      }
    }
    Promise.all([
      cachedImageUrls().then((u) => setCacheInfo(u.size)),
      refreshSetStatus(),
    ])
  }, [caching, refreshSetStatus])

  const progressPct = progress && progress.total > 0
    ? Math.round((progress.done / progress.total) * 100)
    : 0

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Save card images">
      <div className="space-y-5">
        <p className={`text-sm ${muted}`}>
          {cacheInfo === null ? 'Checking saved images…' : cacheInfo > 0 ? (
            <><span className="font-bold tabular-nums text-slate-900 dark:text-white">{cacheInfo.toLocaleString()}</span> {cacheInfo === 1 ? 'image' : 'images'} saved on this device.</>
          ) : 'No images saved yet. Pick the sets you want to see offline.'} This feature is experimental.
        </p>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className={sectionTitle}>Sets</h3>
            <div className="flex items-center">
              <button type="button" onClick={() => setSelectedSets([...sets])} className={textButton}>Select all</button>
              <button type="button" onClick={() => setSelectedSets([])} disabled={!selectedSets.length} className={textButton}>Clear</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sets.map((set) => {
              const status = setStatus[set]
              return (
                <button
                  key={set}
                  type="button"
                  onClick={() => setSelectedSets((prev) => (prev.includes(set) ? prev.filter((s) => s !== set) : [...prev, set]))}
                  aria-pressed={selectedSets.includes(set)}
                  className={pill}
                >
                  {set}
                  {!!status?.cached && (status.cached === status.total
                    ? <span role="img" aria-label="saved" className="text-green-700 dark:text-green-400"><Icon name="check" size="w-3 h-3" /></span>
                    : <span className="tabular-nums font-normal">{status.cached}/{status.total}</span>)}
                </button>
              )
            })}
          </div>
        </div>

        {progress && progress.total > 0 && (
          <div className="space-y-2">
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#2e303a] overflow-hidden">
              <div className="h-full rounded-full bg-[#2563eb] transition-all duration-200" style={{ width: `${progressPct}%` }} />
            </div>
            <p role="status" className={`text-sm tabular-nums ${muted}`}>
              {!caching && progress.done === progress.total && progress.failed > 0 ? (
                <span className="text-amber-700 dark:text-amber-300">{progress.total - progress.failed} saved, {progress.failed} failed. Save again to retry.</span>
              ) : !caching && progress.done === progress.total ? (
                <span className="text-green-700 dark:text-green-400">All images saved.</span>
              ) : (
                <>
                  Saving {progress.done}/{progress.total}…
                  {progress.failed > 0 && <span className="text-amber-700 dark:text-amber-300"> {progress.failed} failed</span>}
                </>
              )}
            </p>
          </div>
        )}

        {/* Pinned: the set list is longer than a phone screen */}
        <div className="sticky -bottom-6 -mx-4 sm:-mx-6 -mb-6 px-4 sm:px-6 py-3 flex items-center gap-2 border-t border-slate-200 dark:border-[#2e303a] bg-white dark:bg-[#1a1d2e]">
          <button type="button" onClick={handleStartCaching} disabled={selectedSets.length === 0 || caching} className={`${primaryButton} flex-1`}>
            {caching ? 'Saving…' : 'Save images'}
          </button>
          {caching ? (
            <button type="button" onClick={() => { abortRef.current = true }} className={button}>Cancel</button>
          ) : (
            <button type="button" onClick={handleClearCache} disabled={!cacheInfo} className={`${button} text-red-700 dark:text-red-400`}>Delete saved</button>
          )}
        </div>
      </div>
    </Modal>
  )
}
