import { useState } from 'react'
import { convert, CURRENCIES, formatMoney, parseRate, type Currency } from './prices'

// Named for the deck page, which had them first; renaming would lose saved rates
const CURRENCY_KEY = 'optcg-deck-currency'
const RATES_KEY = 'optcg-deck-rates'
const ROUND_KEY = 'optcg-deck-round'

const loadCurrency = (): Currency => {
  const saved = localStorage.getItem(CURRENCY_KEY)
  return saved && Object.hasOwn(CURRENCIES, saved) ? (saved as Currency) : 'JPY'
}
const loadRates = (): Partial<Record<Currency, string>> => {
  try {
    return JSON.parse(localStorage.getItem(RATES_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** The currency prices are shown in and its typed rate, saved on this device and shared by the deck and prices pages. */
export function useCurrency() {
  const [currency, setCurrency] = useState(loadCurrency)
  const [rates, setRates] = useState(loadRates) // as typed, one per currency
  const [round, setRound] = useState(() => localStorage.getItem(ROUND_KEY) === '1')
  const rateText = rates[currency] ?? ''
  const rate = currency === 'JPY' ? undefined : parseRate(rateText)
  const toLocal = (amount: number) => (rate ? convert(amount, rate, round) : amount)
  const format = (amount: number) => formatMoney(amount, rate ? currency : 'JPY')

  return {
    currency, rateText, rate, round, toLocal, format,
    show: (amount: number) => format(toLocal(amount)),
    pickCurrency: (c: Currency) => {
      setCurrency(c)
      localStorage.setItem(CURRENCY_KEY, c)
    },
    changeRate: (value: string) => {
      const next = { ...rates, [currency]: value }
      setRates(next)
      localStorage.setItem(RATES_KEY, JSON.stringify(next))
    },
    toggleRound: () => {
      setRound(!round)
      localStorage.setItem(ROUND_KEY, round ? '0' : '1')
    },
  }
}
