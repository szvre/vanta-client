// node website/build.mjs: src/ + public/ -> dist/. SITE_VERSION: a release other than package.json's. Version, size and file name of the download come from release/.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const here = dirname(fileURLToPath(import.meta.url))
const read = (f) => readFileSync(join(here, f), 'utf8')
const url = process.env.SITE_URL ?? 'https://vanta-client.pages.dev'
const repo = 'https://github.com/szvre/vanta-client'
const version = process.env.SITE_VERSION ?? JSON.parse(read('../package.json')).version
const exe = `VantaClient-Setup-${version}.exe`
const setup = readFileSync(join(here, '../release', exe))
const PIECE = 24 * 1024 * 1024 // Cloudflare Pages takes files up to 25 MB; src/worker.js joins the pieces
const values = {
  url, repo, version,
  exe, bytes: setup.length, parts: Math.ceil(setup.length / PIECE),
  build: createHash('sha256').update(setup).digest('hex').slice(0, 12), // names the pieces, so two builds of one version never mix
  file: `/download/${exe}`,
  size: Math.round(setup.length / 1e6),
  v: createHash('sha1').update(read('src/style.css') + read('src/app.js')).digest('hex').slice(0, 8)
}
const names = new Set([...read('src/index.html').matchAll(/\{\{icon:([\w-]+)\}\}/g)].map((m) => m[1]))
const icons = {}
for (const n of names) icons[n] = (await import(`../node_modules/lucide-react/dist/esm/icons/${n}.mjs`)).__iconData.node
const icon = (name) => {
  const nodes = icons[name]
  const inner = nodes.map(([t, { key, ...a }]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** src/partners.json: [{ "name", "url" (https), "text", "image" (file in public/partners), "paid": true for a paid advert }] */
values.partners = ((list) => list.length
  ? `<div class="partners">${list.map((p) => {
      if (!/^https:\/\//.test(p.url)) throw new Error(`${p.name}: the address must start with https://`)
      return `<a href="${esc(p.url)}" rel="noopener${p.paid ? ' sponsored' : ''}">${p.image ? `<img loading="lazy" src="/partners/${esc(p.image)}" width="64" height="64" alt="">` : ''}<h3>${esc(p.name)}</h3><p>${esc(p.text)}</p>${p.paid ? '<small>Paid partnership</small>' : ''}</a>`
    }).join('')}</div>`
  : `<div class="nopartner"><div><h3>No partners yet</h3><p>Would you like to work with Vanta? Write to us on GitHub.</p></div><a class="btn ghost" href="${repo}/issues">Get in touch</a></div>`)(JSON.parse(read('src/partners.json')))
const fill = (s) => s.replace(/\{\{icon:([\w-]+)\}\}/g, (_, n) => icon(n)).replace(/\{\{(\w+)\}\}/g, (m, k) => {
  if (!(k in values)) throw new Error(`unknown ${m}`)
  return values[k]
})
/** A picture's address changes with its content, so nobody keeps seeing an old one from their browser's cache. */
const stamp = (name) => `${name}.webp?${createHash('sha1').update(readFileSync(join(here, 'public/img', `${name}.webp`))).digest('hex').slice(0, 8)}`
const pictures = (s) => s.replace(/\/img\/([\w-]+)\.webp/g, (_, n) => `/img/${stamp(n)}`).replace(/data-img="([\w-]+)"/g, (_, n) => `data-img="${stamp(n)}"`)
const dist = join(here, 'dist')
rmSync(dist, { recursive: true, force: true })
mkdirSync(dist)
cpSync(join(here, 'public'), dist, { recursive: true })
for (const f of ['index.html', '404.html', 'privacy.html', 'robots.txt', 'sitemap.xml', '_headers']) writeFileSync(join(dist, f), pictures(fill(read(`src/${f}`))))
for (const f of ['style.css', 'app.js']) cpSync(join(here, 'src', f), join(dist, f))
writeFileSync(join(dist, '_worker.js'), fill(read('src/worker.js')))
mkdirSync(join(dist, 'dl'))
for (let i = 0; i < values.parts; i++) writeFileSync(join(dist, 'dl', `${values.build}.${i}.bin`), setup.subarray(i * PIECE, (i + 1) * PIECE))
writeFileSync(join(dist, '_routes.json'), JSON.stringify({ version: 1, include: ['/download/*'], exclude: [] }))
console.log(`website/dist for ${url}, Vanta ${version}`)
