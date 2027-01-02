// GET /download/VantaClient-Setup-<version>.exe: the installer. Cloudflare Pages stores files up to 25 MB,
// so build.mjs cuts it into pieces and they are joined here while they are sent.
const FILE = '{{exe}}', BUILD = '{{build}}', BYTES = Number('{{bytes}}'), PARTS = Number('{{parts}}')

function download(request, env, ctx) {
  const headers = {
    'Content-Type': 'application/vnd.microsoft.portable-executable',
    'Content-Disposition': `attachment; filename="${FILE}"`,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  }
  if (request.method === 'HEAD') return new Response(null, { headers: { ...headers, 'Content-Length': String(BYTES) } })
  // a fixed length: the browser shows the progress, and a download that stops early counts as failed
  const { readable, writable } = new FixedLengthStream(BYTES)
  const send = async () => {
    try {
      for (let i = 0; i < PARTS; i++) {
        const part = await env.ASSETS.fetch(new URL(`/dl/${BUILD}.${i}.bin`, request.url))
        if (!part.ok) throw new Error(`piece ${i}: ${part.status}`)
        await part.body.pipeTo(writable, { preventClose: true })
      }
      await writable.close()
    } catch (e) {
      await writable.abort(e).catch(() => {})
    }
  }
  ctx.waitUntil(send())
  return new Response(readable, { headers })
}

// _routes.json sends only /download/* here; everything else is a plain file
export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/download/')) return env.ASSETS.fetch(request)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    // an older link leads to the current version
    return pathname === `/download/${FILE}` ? download(request, env, ctx) : Response.redirect(new URL('/#download', request.url), 302)
  }
}
