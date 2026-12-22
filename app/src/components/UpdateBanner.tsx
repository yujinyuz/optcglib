import { useState } from 'react'
import { Toast } from './ui'

interface UpdateBannerProps {
  needRefresh: boolean
  onUpdate: () => void
}

export default function UpdateBanner({ needRefresh, onUpdate }: UpdateBannerProps) {
  const [dismissed, setDismissed] = useState(false)

  // Hide in dev — Vite regenerates the SW on every restart, so needRefresh is always true
  if (import.meta.env.DEV || !needRefresh || dismissed) return null

  return (
    <Toast onDismiss={() => setDismissed(true)}>
      New version available
      <button type="button" onClick={() => onUpdate()} className="min-h-11 px-2 font-bold underline">Update</button>
    </Toast>
  )
}
