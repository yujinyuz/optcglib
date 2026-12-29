import { pct, usePrices } from '../lib/prices'
import { button, muted, sectionTitle } from '../lib/ui'
import { useCurrency } from '../lib/useCurrency'
import { Icon } from './ui'

interface PriceLinksProps {
  baseId: string
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const min = Math.min(...points), max = Math.max(...points)
  const w = 60, h = 16
  const xy = points.map((p, i) => `${(i / (points.length - 1)) * w},${max === min ? h / 2 : h - ((p - min) / (max - min)) * h}`)
  return (
    <svg width={w} height={h} viewBox={`-1 -1 ${w + 2} ${h + 2}`} className="shrink-0 text-slate-600 dark:text-[#94a3b8]" aria-hidden="true">
      <polyline points={xy.join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

export function Change({ value }: { value: number }) {
  if (value === 0) return null
  return (
    <span className={`text-xs font-semibold shrink-0 ${value > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
      <span className="sr-only">{value > 0 ? 'up' : 'down'} </span>
      <span aria-hidden="true">{value > 0 ? '▲' : '▼'}</span>{Math.abs(value)}%
    </span>
  )
}

function PriceRows({ baseId }: { baseId: string }) {
  const data = usePrices()
  const { show } = useCurrency()
  const entries = data?.cards[baseId]
  if (!entries?.length) return null

  return (
    <div className="mb-3">
      <ul className="space-y-1">
        {entries.map((e) => {
          const prices = e.h.map(([, p]) => p)
          const last = prices[prices.length - 1]
          const prev = prices[prices.length - 2]
          const change = pct(last, prev)
          const row = (
            <>
              <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#25283a] text-slate-600 dark:text-[#94a3b8] shrink-0">{e.rarity}</span>
              <span className="truncate text-slate-600 dark:text-[#94a3b8] text-xs min-w-0 flex-1">
                <a
                  href={`https://yuyu-tei.jp/sell/opc/card/${e.cid}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563eb] dark:hover:text-[#60a5fa] hover:underline focus-visible:underline"
                >
                  {e.name_en ?? e.name}
                </a>
              </span>
              <Sparkline points={prices} />
              <Change value={change} />
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">{show(last)}</span>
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
                  <Icon name="down" size="w-3 h-3" className={`transition-transform group-open:rotate-180 ${muted}`} />
                </summary>
                <ol className="mt-1 mb-2 ml-2 pl-3 pr-4 border-l border-slate-200 dark:border-[#2e303a] space-y-0.5">
                  {e.h.map(([date, price], i) => (
                    <li key={date} className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#94a3b8]">
                      <span className="tabular-nums flex-1">{date}</span>
                      <Change value={pct(price, e.h[i - 1]?.[1])} />
                      <span className="tabular-nums text-slate-900 dark:text-white">{show(price)}</span>
                    </li>
                  )).reverse()}
                </ol>
              </details>
            </li>
          )
        })}
      </ul>
      <p className={`mt-1.5 text-xs ${muted}`}>Yuyu-Tei, {data?.updated}</p>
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
    <section className="mt-6">
      <h2 className={`${sectionTitle} mb-2`}>Prices</h2>
      <PriceRows baseId={baseId} />
      <div className="flex items-center gap-1.5 flex-wrap">
        {links.map((link) => (
          <a key={link.name} href={link.url} target="_blank" rel="noopener noreferrer" className={button}>
            <img src={link.icon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
            {link.name}
          </a>
        ))}
      </div>
    </section>
  )
}
