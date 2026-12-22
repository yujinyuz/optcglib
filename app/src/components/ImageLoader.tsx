import { useState } from 'react'
import { dropFailedImages } from '../lib/imageCache'

interface ImageLoaderProps {
  src: string
  alt: string
  className?: string
  onClick?: () => void
  onError?: () => void
}

export default function ImageLoader({ src, alt, className = '', onClick, onError }: ImageLoaderProps) {
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

  return (
    <div className={`relative ${className}`}>
      {!loaded && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-[#1a1d2e]">
          <img
            src="/loading-logo.webp"
            alt=""
            className="w-16 opacity-30 animate-pulse dark:invert"
          />
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-[#1a1d2e]">
          <img
            src="/loading-logo.webp"
            alt=""
            className="w-16 opacity-20 dark:invert"
          />
        </div>
      )}
      {!error && (
        <img
          src={src}
          alt={alt}
          className={`${className} ${loaded ? 'opacity-100' : 'opacity-0'}`}
          style={{ transition: 'opacity 200ms var(--ease-out-quart)' }}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => { setError(true); dropFailedImages([src]).catch(() => {}); onError?.() }}
          onClick={onClick}
        />
      )}
    </div>
  )
}
