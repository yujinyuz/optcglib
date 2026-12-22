import { CURRENCIES, type Currency } from '../lib/prices'
import type { useCurrency } from '../lib/useCurrency'

const field = 'min-h-11 sm:min-h-9 text-base sm:text-sm rounded-lg px-2 py-1.5 bg-white dark:bg-[#1a1d2e] border border-slate-200 dark:border-[#2e303a]'

/** Currency, typed rate and rounding; spread useCurrency() into it. */
export default function CurrencyPicker({ currency, rateText, rate, round, pickCurrency, changeRate, toggleRound, className = '' }: ReturnType<typeof useCurrency> & { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <select className={field} value={currency} onChange={(e) => pickCurrency(e.target.value as Currency)} aria-label="Currency">
        {['JPY', ...Object.keys(CURRENCIES)].map((c) => <option key={c}>{c}</option>)}
      </select>
      {currency !== 'JPY' && (
        <>
          <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-[#94a3b8]">
            Rate ¥1 =
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              list={currency === 'PHP' ? 'php-rates' : undefined}
              value={rateText}
              onChange={(e) => changeRate(e.target.value)}
              onFocus={(e) => e.target.select()}
              aria-invalid={rateText.trim() !== '' && !rate}
              placeholder={currency === 'PHP' ? '0.4' : 'rate'}
              className={`${field} w-20 tabular-nums aria-invalid:border-red-500`}
            />
          </label>
          <datalist id="php-rates">
            {['0.2', '0.25', '0.3', '0.4'].map((r) => <option key={r} value={r} />)}
          </datalist>
          <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-[#94a3b8]">
            <input type="checkbox" checked={round} onChange={toggleRound} />
            Round off
          </label>
        </>
      )}
    </div>
  )
}
