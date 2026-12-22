import { muted, sectionTitle } from '../lib/ui'
import { COLOR_HEX } from '../types'
import { Modal, Steps } from './ui'

const FEATURES = [
  ['Offline', 'The card database (about 2.5MB) downloads to your device on your first visit. After that, search and filters work without a connection.'],
  ['Language', 'Switch card names and effect text between English and Japanese.'],
  ['Theme', 'Switch between light and dark. Your choice is saved for next time.'],
  ['Card images', 'Turn card images on or off. They turn off by themselves on a slow network, but you can load them anyway.'],
  ['Install app', 'Add OPTCG Lib to your home screen and open it like any other app.'],
]

export default function HelpModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Help & guide">
      <div className={`space-y-6 text-sm leading-relaxed ${muted}`}>
        <HelpSection title="Getting started">
          <Steps
            items={[
              <><Term>Search:</Term> type a card name, a number (like ST01-001) or words from its effect in the search bar.</>,
              <><Term>Combine terms:</Term> <Code>op13 luffy green</Code> finds the green Luffy cards from OP-13. Capital letters make no difference.</>,
              <><Term>Filter:</Term> tap a color or category above the cards, or open Filters for rarity, attribute, cost, power, counter, set and block. On wide screens the panel is always open.</>,
              <><Term>Open a card:</Term> tap it for a larger image, effect text, prices and the packs it appears in.</>,
              <><Term>Clear filters:</Term> tap a selected color or category again to turn it off. Other filters show as chips below the search bar: tap one to remove it, or “Clear all” to reset everything.</>,
            ]}
          />
        </HelpSection>

        <HelpSection title="Card symbols">
          <div className="space-y-4">
          {/* Color strip */}
          <SymbolRow label="Color strip">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <div className="w-16 h-1.5 rounded-full" style={{ backgroundColor: COLOR_HEX.Red }} />
                <span className="text-xs">Single color</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-16 h-1.5 rounded-full" style={{ background: `linear-gradient(90deg, ${COLOR_HEX.Red}, ${COLOR_HEX.Blue})` }} />
                <span className="text-xs">Multi-color</span>
              </div>
            </div>
          </SymbolRow>

          {/* Cost circle */}
          <SymbolRow label="Cost circle">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold text-white shadow-sm" style={{ backgroundColor: COLOR_HEX.Red }}>5</span>
              <span className="text-xs">Cost to play</span>
            </div>
          </SymbolRow>

          {/* Power */}
          <SymbolRow label="Power">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white">6000</span>
              <span className="text-xs">Attack / Defense value</span>
            </div>
          </SymbolRow>

          {/* Attributes */}
          <SymbolRow label="Attributes">
            <div className="flex items-center gap-1.5">
              <AttributeBadge attr="Strike" />
              <AttributeBadge attr="Slash" />
              <AttributeBadge attr="Ranged" />
              <AttributeBadge attr="Wisdom" />
              <AttributeBadge attr="Special" />
            </div>
          </SymbolRow>

          {/* Counter strip */}
          <SymbolRow label="Counter">
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center bg-slate-900 dark:bg-black w-3 py-1.5 rounded-r">
                <span className="text-[7px] font-bold text-white tracking-wider" style={{ writingMode: 'vertical-lr', textOrientation: 'mixed', transform: 'rotate(180deg)' }}>⚡ +1000</span>
              </div>
              <span className="text-xs">Vertical strip on the left: counter value added when defending</span>
            </div>
          </SymbolRow>

          {/* Leader crown */}
          <SymbolRow label="Leader">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium tracking-[0.3em] uppercase" style={{ color: '#f59e0b' }}>
                <svg className="w-3 h-3 inline-block mr-0.5 -mt-0.5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm2-2h10v2H7v-2z" />
                </svg>
                Leader
              </span>
              <span className="text-xs">Crown icon marks your deck leader</span>
            </div>
          </SymbolRow>

          {/* DON!! */}
          <SymbolRow label="DON!!">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium tracking-[0.3em] uppercase" style={{ color: '#ec4899' }}>DON!!</span>
              <span className="text-xs">Resource cards used to pay costs</span>
            </div>
          </SymbolRow>

          {/* Variant suffix */}
          <SymbolRow label="Variants">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-900 dark:text-white">Card Name<span className="text-[10px] font-normal text-slate-600 dark:text-[#94a3b8]"> (Parallel)</span></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-900 dark:text-white">Card Name<span className="text-[10px] font-normal text-slate-600 dark:text-[#94a3b8]"> (Reprint)</span></span>
              </div>
            </div>
          </SymbolRow>

          {/* Bottom banner */}
          <SymbolRow label="Bottom banner">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="px-1 rounded font-bold bg-amber-500 text-white text-[10px]">L</span>
                <span className="text-xs">Leader rarity</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['C', 'UC', 'R', 'SR', 'SEC', 'SP', 'TR', 'P'] as const).map((r) => (
                  <span key={r} className="px-1 rounded bg-white/20 text-[10px] font-bold text-white dark:text-white border border-white/10" style={{ backgroundColor: 'rgba(100,116,139,0.35)' }}>{r}</span>
                ))}
                <span className="text-xs ml-1">Rarity abbreviations</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-white/20 text-[10px] font-bold text-white dark:text-white border border-white/10" style={{ backgroundColor: 'rgba(100,116,139,0.35)' }}>2</span>
                <span className="text-xs">Block number</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-900 text-[10px] font-bold">★</span>
                <span className="text-xs">Parallel art shown</span>
              </div>
            </div>
          </SymbolRow>
          </div>
        </HelpSection>

        <HelpSection title="Settings and features">
          <dl className="space-y-3">
            {FEATURES.map(([name, text]) => (
              <div key={name}>
                <dt className="font-semibold text-slate-900 dark:text-white">{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </HelpSection>
      </div>
    </Modal>
  )
}

function HelpSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className={`${sectionTitle} mb-2`}>{title}</h3>
      {children}
    </section>
  )
}

const Term = ({ children }: { children: React.ReactNode }) => <strong className="text-slate-900 dark:text-white">{children}</strong>
const Code = ({ children }: { children: React.ReactNode }) => <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-[#25283a] text-xs font-mono text-slate-900 dark:text-white">{children}</code>

/* ── Inline symbol helpers ────────────────────────────────── */

function SymbolRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="shrink-0 text-xs font-semibold w-20 pt-0.5">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

const ATTR_MAP: Record<string, { kanji: string; color: string }> = {
  Strike: { kanji: '打', color: '#eab308' },
  Slash: { kanji: '斬', color: '#3b82f6' },
  Ranged: { kanji: '射', color: '#e74c3c' },
  Wisdom: { kanji: '知', color: '#22c55e' },
  Special: { kanji: '特', color: '#a855f7' },
}

function AttributeBadge({ attr }: { attr: string }) {
  const info = ATTR_MAP[attr]
  if (!info) return null
  const textColor = ['#eab308', '#22c55e'].includes(info.color) ? 'text-[#1a1a2e]' : 'text-white'
  return (
    <span
      className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold ${textColor}`}
      style={{ backgroundColor: info.color }}
      title={attr}
    >
      {info.kanji}
    </span>
  )
}
