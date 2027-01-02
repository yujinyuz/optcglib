import { Component, type ReactNode } from 'react'
import { muted, primaryButton, surface } from '../lib/ui'

export function ErrorScreen({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <div role="alert" className="min-h-screen flex items-center justify-center px-4">
      <div className={`${surface} rounded-2xl p-6 max-w-md w-full text-sm ${muted}`}>
        <h1 className="mb-2 text-lg font-bold text-slate-900 dark:text-white">{title}</h1>
        <p>{children}</p>
        <p className="mt-2 font-mono text-xs wrap-anywhere">{detail}</p>
        <button type="button" onClick={() => window.location.reload()} className={`${primaryButton} mt-4`}>Reload</button>
      </div>
    </div>
  )
}

/** Without this, an error while rendering leaves a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? 'Unknown error' }
  }
  render() {
    if (this.state.error === null) return this.props.children
    return <ErrorScreen title="Something went wrong" detail={String(this.state.error)}>Your saved decks are still on this device. Reload to continue.</ErrorScreen>
  }
}
