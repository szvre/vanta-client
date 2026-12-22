// Generates the in-game client's GUI textures (rounded panels, icons, logos) with Chromium's
// anti-aliased canvas. Run: npx electron tools/gen-mod-assets.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const OUT = path.join(__dirname, '..', 'mod', 'src', 'main', 'resources', 'assets', 'vanta', 'textures', 'gui')
const ICONS = ['shirt', 'users', 'image', 'package', 'user', 'x', 'layout-dashboard', 'monitor', 'gauge', 'palette', 'folder', 'refresh-cw', 'check',
  'plus', 'chevron-left', 'chevron-right', 'send', 'user-plus', 'message-square', 'settings', 'move', 'eye', 'eye-off', 'trash', 'upload', 'rotate-ccw',
  'camera', 'log-in', 'gamepad-2', 'circle-user', 'sliders-horizontal', 'pencil', 'arrow-left-right', 'wifi', 'search', 'circle', 'crosshair', 'power', 'languages', 'person-standing', 'play', 'server']
// drawn smaller and at a finer scale on the main menu: their own set, so they stay smooth there
const MENU_ICONS = ['layout-dashboard', 'shirt', 'users', 'image', 'languages', 'person-standing', 'power', 'user', 'package', 'settings', 'chevron-right', 'chevron-down', 'play', 'server']
const MENU_RADII = [8, 12, 16, 20, 28]
const RADII = [2, 3, 4, 5, 6, 8, 10, 12]
const SCALE = 8

function iconSvg(name) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'lucide-react', 'dist', 'esm', 'icons', name + '.mjs'), 'utf8')
  const alias = /^export \{ default \} from '\.\/([\w-]+)\.mjs'/.exec(src) // renamed icon
  if (alias) return iconSvg(alias[1])
  const m = /const __iconData = (\{[\s\S]*?\n\});/.exec(src)
  const node = Function('return ' + m[1])().node
  const parts = node.map(([tag, attrs]) => '<' + tag + ' ' + Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ') + '/>')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</svg>`
}

const OUTER = 'M4 6.5 H8.8 L16 20.2 L23.2 6.5 H28 L16 27.5 Z'
const INNER = 'M10.8 6.5 H13.5 L16 11.4 L18.5 6.5 H21.2 L16 16.6 Z'
const logoSvg = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="3 5 26 24"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa6ff"/><stop offset="1" stop-color="#6a7af2"/></linearGradient></defs><path d="${OUTER}" fill="url(#g)"/><path d="${INNER}" fill="#ececf1"/></svg>`
// white-only badge for the tab list, sitting low in its square so it lines up with the name text
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><g transform="translate(2.2 8) scale(0.8)"><path d="${OUTER}" fill="#ffffff"/><path d="${INNER}" fill="#ffffff" fill-opacity="0.78"/></g></svg>`

process.on('unhandledRejection', (e) => { console.error(e); app.exit(1) })
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await w.loadURL('data:text/html,<canvas id=c></canvas>')
  const render = (svg, wpx, hpx) =>
    w.webContents.executeJavaScript(`new Promise((res, rej) => { const i = new Image(); i.onload = () => { const c = document.getElementById('c'); c.width = ${wpx}; c.height = ${hpx}; const g = c.getContext('2d'); g.clearRect(0,0,${wpx},${hpx}); g.drawImage(i, 0, 0, ${wpx}, ${hpx}); res(c.toDataURL('image/png')) }; i.onerror = rej; i.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))} })`)
  const save = (rel, dataUrl) => {
    const f = path.join(OUT, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, Buffer.from(dataUrl.split(',')[1], 'base64'))
  }
  for (const r of RADII) {
    const L = 2 * r + 2, P = L * SCALE, R = r * SCALE
    const fill = `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect x="0" y="0" width="${P}" height="${P}" rx="${R}" fill="white"/></svg>`
    const ring = `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect x="${SCALE / 2}" y="${SCALE / 2}" width="${P - SCALE}" height="${P - SCALE}" rx="${R - SCALE / 2}" fill="none" stroke="white" stroke-width="${SCALE}"/></svg>`
    const meta = JSON.stringify({ gui: { scaling: { type: 'nine_slice', width: L, height: L, border: r, stretch_inner: true } } })
    save(`sprites/round/r${r}.png`, await render(fill, P, P))
    fs.writeFileSync(path.join(OUT, `sprites/round/r${r}.png.mcmeta`), meta)
    save(`sprites/round/o${r}.png`, await render(ring, P, P))
    fs.writeFileSync(path.join(OUT, `sprites/round/o${r}.png.mcmeta`), meta)
  }
  for (const r of MENU_RADII) {
    const L = 2 * r + 2, P = L * 2, R = r * 2
    const meta = JSON.stringify({ gui: { scaling: { type: 'nine_slice', width: L, height: L, border: r, stretch_inner: true } } })
    save(`sprites/menu/r${r}.png`, await render(`<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect width="${P}" height="${P}" rx="${R}" fill="white"/></svg>`, P, P))
    save(`sprites/menu/o${r}.png`, await render(`<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect x="1.25" y="1.25" width="${P - 2.5}" height="${P - 2.5}" rx="${R - 1.25}" fill="none" stroke="white" stroke-width="2.5"/></svg>`, P, P))
    for (const k of ['r', 'o']) fs.writeFileSync(path.join(OUT, `sprites/menu/${k}${r}.png.mcmeta`), meta)
  }
  for (const n of MENU_ICONS) save(`sprites/menu/${n}.png`, await render(iconSvg(n), 32, 32))
  // soft round spot: shadows, glows and dark areas behind text
  save('sprites/menu/spot.png', await render('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="128" height="128" fill="url(#g)"/></svg>', 128, 128))
  // the name in two weights, as pictures (letter spacing and the thin weight aren't in the game font)
  const inter = fs.readFileSync(path.join(__dirname, 'fonts', 'InterVariable.woff2')).toString('base64')
  const blur = JSON.stringify({ texture: { blur: true, clamp: true } })
  for (const [name, weight, spacing] of [['wordmark', 700, 0.26], ['wordmark_thin', 200, 0.3]]) {
    const url = await w.webContents.executeJavaScript(`(async () => { const f = new FontFace('IV', 'url(data:font/woff2;base64,${inter})', { weight: '100 900' }); await f.load(); document.fonts.add(f); const c = document.getElementById('c'); c.width = 1024; c.height = 200; const g = c.getContext('2d'); g.clearRect(0,0,1024,200); g.fillStyle = '#fff'; g.font = '${weight} 190px IV'; let x = 0; const ls = 'VANTA'.split(''); const ws = ls.map((l) => g.measureText(l).width); const gap = 190 * ${spacing}; const total = ws.reduce((a, b) => a + b, 0) + gap * 4; g.setTransform(1024 / total, 0, 0, 1024 / total, 0, 0); ls.forEach((l, i) => { g.fillText(l, x, 200 * total / 1024 - 6); x += ws[i] + gap }); return JSON.stringify([c.toDataURL('image/png'), total, 190 * 0.727]) })()`)
    const [png, total, cap] = JSON.parse(url)
    console.log(name, 'cap height is', ((cap / total) * 1024).toFixed(1), 'px of 1024 wide')
    save(`${name}.png`, png)
    fs.writeFileSync(path.join(OUT, `${name}.png.mcmeta`), blur)
  }
  for (const n of ICONS) save(`sprites/icon/${n}.png`, await render(iconSvg(n), 64, 64))
  save('sprites/icon/vanta.png', await render(logoSvg(64), 64, 64))
  save('sprites/badge.png', await render(badgeSvg, 32, 32))
  // golden badge for Vanta's own accounts: same shape, gold gradient
  const goldSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a3"/><stop offset="0.55" stop-color="#f5c242"/><stop offset="1" stop-color="#c98a12"/></linearGradient></defs><g transform="translate(2.2 8) scale(0.8)"><path d="${OUTER}" fill="url(#g)"/><path d="${INNER}" fill="url(#g)" fill-opacity="0.8"/></g></svg>`
  save('sprites/badge_gold.png', await render(goldSvg, 32, 32))
  save('logo.png', await render(logoSvg(128), 128, 128))
  console.log('generated', RADII.length * 2, 'panels,', ICONS.length + 1, 'icons, logo, badge')
  app.quit()
})
