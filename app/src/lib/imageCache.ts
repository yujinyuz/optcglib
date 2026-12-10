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
