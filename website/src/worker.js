// GET /latest: version, size and address of the newest release. The page asks here and not GitHub, so
// visitors' browsers contact nobody else until they click Download.
const REPO = 'https://github.com/szvre/vanta-client/releases'

async function latest(request, ctx) {
  const key = new Request(new URL('/latest', request.url)) // never the caller's own query
  const known = await caches.default.match(key)
  if (known) return known
  let found = {}
  try {
    const r = await fetch(`${REPO}/latest`, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
    const version = /\/releases\/tag\/v(\d+\.\d+\.\d+)$/.exec(r.headers.get('location') ?? '')?.[1]
    if (version) {
      const url = `${REPO}/download/v${version}/VantaClient-Setup-${version}.zip`
      const zip = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) })
      if (zip.ok) found = { version, url, size: Number(zip.headers.get('content-length')) || 0 }
    }
  } catch {
    // the page keeps the version it was built with
  }
  const res = Response.json(found, { headers: { 'Cache-Control': `public, max-age=${found.version ? 600 : 60}`, 'X-Content-Type-Options': 'nosniff' } })
  ctx.waitUntil(caches.default.put(key, res.clone()))
  return res
}

// _routes.json sends only /latest here; everything else is a plain file
export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== '/latest') return env.ASSETS.fetch(request)
    return request.method === 'GET' ? latest(request, ctx) : new Response(null, { status: 405 })
  }
}
