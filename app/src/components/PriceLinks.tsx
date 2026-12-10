import { useEffect, useState } from 'react'

interface PriceLinksProps {
  baseId: string
}

interface PriceEntry { cid: string; rarity: string; name: string; h: [string, number][] }
interface PriceData { updated: string; cards: Record<string, PriceEntry[]> }

// Fetched once and shared by every card detail; failures just hide the price rows
const pricesPromise: Promise<PriceData | null> = fetch('/prices.json')
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null)

const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' })

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const min = Math.min(...points), max = Math.max(...points)
  const w = 60, h = 16
  const xy = points.map((p, i) => `${(i / (points.length - 1)) * w},${max === min ? h / 2 : h - ((p - min) / (max - min)) * h}`)
  return (
    <svg width={w} height={h} viewBox={`-1 -1 ${w + 2} ${h + 2}`} className="shrink-0 text-slate-400 dark:text-[#64748b]" aria-hidden="true">
      <polyline points={xy.join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function pct(now: number, before?: number) {
  return before ? Math.round(((now - before) / before) * 100) : 0
}

function Change({ value }: { value: number }) {
  if (value === 0) return null
  return (
    <span className={`text-xs font-semibold shrink-0 ${value > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
      {value > 0 ? '▲' : '▼'}{Math.abs(value)}%
    </span>
  )
}

function PriceRows({ baseId }: { baseId: string }) {
  const [data, setData] = useState<PriceData | null>(null)
  useEffect(() => { pricesPromise.then(setData) }, [])
  const entries = data?.cards[baseId]
  if (!entries?.length) return null

  return (
    <div className="mt-3">
      <ul className="space-y-1">
        {entries.map((e) => {
          const prices = e.h.map(([, p]) => p)
          const last = prices[prices.length - 1]
          const prev = prices[prices.length - 2]
          const change = pct(last, prev)
          const row = (
            <>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1a1d2e] text-slate-600 dark:text-[#94a3b8] shrink-0">{e.rarity}</span>
              <span className="truncate text-slate-500 dark:text-[#94a3b8] text-xs min-w-0 flex-1">{e.name}</span>
              <Sparkline points={prices} />
              <Change value={change} />
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">{yen.format(last)}</span>
            </>
          )
          if (e.h.length < 2) {
            return <li key={e.cid} className="flex items-center gap-2 text-sm pr-5" title={e.name}>{row}</li>
          }
          return (
            <li key={e.cid} title={e.name}>
              <details className="group">
                <summary className="flex items-center gap-2 text-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  {row}
                  <svg className="w-3 h-3 shrink-0 text-slate-400 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </summary>
                <ol className="mt-1 mb-2 ml-2 pl-3 pr-4 border-l border-slate-200 dark:border-[#2e303a] space-y-0.5">
                  {e.h.map(([date, price], i) => (
                    <li key={date} className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#94a3b8]">
                      <span className="tabular-nums flex-1">{date}</span>
                      <Change value={pct(price, e.h[i - 1]?.[1])} />
                      <span className="tabular-nums text-slate-700 dark:text-slate-200">{yen.format(price)}</span>
                    </li>
                  )).reverse()}
                </ol>
              </details>
            </li>
          )
        })}
      </ul>
      <p className="mt-1 text-[10px] text-slate-400 dark:text-[#64748b]">Yuyu-Tei prices as of {data?.updated}</p>
    </div>
  )
}

export default function PriceLinks({ baseId }: PriceLinksProps) {
  const links = [
    { name: 'Mercard', url: `https://www.mercardop.jp/product-list?keyword=${encodeURIComponent(baseId)}`, icon: '/icons/mercard.png' },
    { name: 'Yuyu-Tei', url: `https://yuyu-tei.jp/sell/opc/s/search?search_word=${encodeURIComponent(baseId)}`, icon: '/icons/yuyutei.png' },
    { name: 'TCGPlayer', url: `https://www.tcgplayer.com/search/one-piece-card-game/product?q=${encodeURIComponent(baseId)}&view=grid&productLineName=one-piece-card-game`, icon: '/icons/tcgplayer.png' },
    { name: 'CardRush', url: `https://www.cardrush-op.jp/product-list?keyword=${encodeURIComponent(baseId)}`, icon: '/icons/cardrush.png' },
  ]

  return (
    <>
    <PriceRows baseId={baseId} />
    <div className="flex items-center gap-1.5 mt-3 flex-wrap">
      <span className="text-[11px] text-slate-500 dark:text-[#64748b] uppercase tracking-wider font-semibold shrink-0">Price</span>
      {links.map((link) => (
        <a
          key={link.name}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] tracking-wider uppercase bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a] rounded-md px-2.5 py-1.5 text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white hover:border-[#3b82f6] hover:-translate-y-0.5 hover:shadow-sm transition-all"
          style={{ transition: 'box-shadow 150ms var(--ease-out-quart), transform 150ms var(--ease-out-quart), border-color 150ms, color 150ms' }}
        >
          <img src={link.icon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
          {link.name}
        </a>
      ))}
    </div>
    </>
  )
}
