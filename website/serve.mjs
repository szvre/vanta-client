// node website/serve.mjs: shows website/dist on http://localhost:4319 with the real headers
import { createServer } from 'http'
import { existsSync, readFileSync, statSync } from 'fs'
import { dirname, extname, join } from 'path'
import { fileURLToPath } from 'url'
const dist = join(dirname(fileURLToPath(import.meta.url)), 'dist')
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }
createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname
  if (path === '/latest') return r.writeHead(200, { 'Content-Type': 'application/json' }).end('{}') // src/worker.js online
  let f = join(dist, path === '/' ? 'index.html' : path === '/privacy' ? 'privacy.html' : path)
  const ok = f.startsWith(dist) && existsSync(f) && statSync(f).isFile()
  if (!ok) f = join(dist, '404.html')
  const head = Object.fromEntries(readFileSync(join(dist, '_headers'), 'utf8').split('\n/')[0].split('\n').slice(1).filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))
  r.writeHead(ok ? 200 : 404, { ...head, 'Content-Type': types[extname(f)] ?? 'text/plain', 'Cache-Control': 'no-store' })
  r.end(readFileSync(f))
}).listen(4319, '127.0.0.1')
