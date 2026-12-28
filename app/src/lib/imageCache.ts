/**
 * URLs of card images in the service-worker caches (served via serveproxy.com).
 * The proxy sends no CORS headers, so cached images are opaque: URLs are readable, sizes are not.
 */
export async function cachedImageUrls(): Promise<Set<string>> {
  const urls = new Set<string>()
  if (!('caches' in window)) return urls
  for (const name of await caches.keys()) {
    for (const req of await (await caches.open(name)).keys()) {
      if (req.url.includes('serveproxy.com')) urls.add(req.url)
    }
  }
  return urls
}

/** Load an image the way the page does. Only an <img> can tell a real image from a proxy error page: a no-cors fetch hides the status. */
export function loadImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  })
}

/** Remove images that failed to load, or the service worker would keep serving the proxy's error for 180 days. */
export async function dropFailedImages(urls: string[]): Promise<void> {
  if (!('caches' in window)) return
  // The service worker stores a response shortly after serving it, so wait for that write (callers with no urls rely on this too)
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const cache = await caches.open('card-images') // cacheName in vite.config.ts
  await Promise.all(urls.map((url) => cache.delete(url)))
}
