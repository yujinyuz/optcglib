import { useState } from 'react'
import { button, divider, muted, sectionTitle } from '../lib/ui'
import DebugInfo from './DebugInfo'
import ImageCacheModal from './ImageCacheModal'
import { Icon, Modal } from './ui'

export default function AboutModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [cacheModalOpen, setCacheModalOpen] = useState(false)

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title="Why I built this">
        <div className="space-y-5">
          <StorySection title="The problem">
            Most card search sites need an internet connection, and the signal at locals is often slow.
            I wanted to look up cards without waiting for a page to load.
          </StorySection>
          <StorySection title="How it works">
            The card database (about 2.5MB) downloads to your device on your first visit. After that, you can search
            and filter cards offline. You can also add it to your home screen like an app.
          </StorySection>
          <details className="group">
            <summary className={`flex items-center justify-between min-h-11 sm:min-h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden ${sectionTitle}`}>
              Diagnostics<Icon name="down" className={`transition-transform group-open:rotate-180 ${muted}`} />
            </summary>
            <DebugInfo />
          </details>

          <button type="button" onClick={() => setCacheModalOpen(true)} className={`${button} w-full`}>
            <Icon name="save" />Save card images for offline use
          </button>
        </div>

        <div className={`${divider} mt-5 pt-4 flex items-center justify-between text-xs ${muted}`}>
          Built with React, Tailwind and SQLite
          <a href="https://github.com/yujinyuz/optcgdb" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white hover:underline">
            Source<Icon name="external" size="w-3.5 h-3.5" />
          </a>
        </div>
      </Modal>
      <ImageCacheModal isOpen={cacheModalOpen} onClose={() => setCacheModalOpen(false)} />
    </>
  )
}

function StorySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className={`${sectionTitle} mb-1`}>{title}</h3>
      <p className={`text-sm leading-relaxed ${muted}`}>{children}</p>
    </section>
  )
}
