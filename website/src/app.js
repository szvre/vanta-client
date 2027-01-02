'use strict'
const $ = (s, e = document) => e.querySelector(s)
const $$ = (s, e = document) => [...e.querySelectorAll(s)]

// ---- download: the page is right as it is; a newer release is picked up by itself
if (!/Windows/.test(navigator.userAgent)) for (const e of $$('.notwin')) e.hidden = false
fetch('/latest')
  .then((r) => (r.ok ? r.json() : {}))
  .then((r) => {
    if (!/^\d+\.\d+\.\d+$/.test(r.version) || r.url !== `https://github.com/szvre/vanta-client/releases/download/v${r.version}/VantaClient-Setup-${r.version}.zip`) return
    // right after a release the remembered answer can be older than this page: never go back
    const built = /\/v(\d+)\.(\d+)\.(\d+)\//.exec($$('[data-dl]')[0].href).slice(1).map(Number)
    const now = r.version.split('.').map(Number)
    const i = now.findIndex((n, k) => n !== built[k])
    if (i >= 0 && now[i] < built[i]) return
    for (const e of $$('[data-dl]')) e.href = r.url
    for (const e of $$('[data-ver]')) e.textContent = `Version ${r.version}`
    if (r.size) for (const e of $$('[data-size]')) e.textContent = ` · ${Math.round(r.size / 1e6)} MB`
  })
  .catch(() => {})

// ---- pixel letters for the HUD, drawn for this page: seven rows a letter, # is a pixel
const GLYPHS = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.', C: '.###.|#...#|#....|#....|#....|#...#|.###.', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  F: '#####|#....|#....|###..|#....|#....|#....', L: '#....|#....|#....|#....|#....|#....|#####', M: '#...#|##.##|#.#.#|#...#|#...#|#...#|#...#', P: '####.|#...#|#...#|####.|#....|#....|#....',
  R: '####.|#...#|#...#|####.|#..#.|#...#|#...#', S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..', W: '#...#|#...#|#...#|#...#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#', Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  i: '#|.|#|#|#|#|#', m: '.....|.....|##.#.|#.#.#|#.#.#|#.#.#|#.#.#', e: '.....|.....|.###.|#...#|#####|#....|.####', ':': '.|#|#|.|.|#|#', '-': '....|....|....|####|....|....|....', ' ': '...|...|...|...|...|...|...',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|#####', 2: '.###.|#...#|....#|..##.|.#...|#....|#####', 3: '.###.|#...#|....#|..##.|....#|#...#|.###.', 4: '...##|..#.#|.#..#|#...#|#####|....#|....#',
  5: '#####|#....|####.|....#|....#|#...#|.###.', 6: '..##.|.#...|#....|####.|#...#|#...#|.###.', 7: '#####|#...#|....#|...#.|..#..|..#..|..#..', 8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|...#.|.##..'
}
/** writes text in an element as pixels, with the soft shadow letters have in the game */
function pixels(el, text) {
  if (el.dataset.now === text) return
  el.dataset.now = text
  let d = ''
  let x = 0
  for (const c of text) {
    const rows = (GLYPHS[c] ?? GLYPHS[' ']).split('|')
    rows.forEach((row, y) => [...row].forEach((p, i) => p === '#' && (d += `M${x + i} ${y}h1v1h-1z`)))
    x += rows[0].length + 1
  }
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${x} 8`)
  for (const shadow of [true, false]) {
    const p = document.createElementNS(ns, 'path')
    p.setAttribute('d', d)
    p.setAttribute('fill', shadow ? '#0008' : 'currentColor')
    if (shadow) (p.setAttribute('transform', 'translate(1 1)'), p.setAttribute('class', 'sh'))
    svg.append(p)
  }
  el.replaceChildren(svg)
}
for (const e of $$('[data-px]')) pixels(e, e.dataset.px)

// ---- HUD you can try
{
  const hud = $('#hud')
  const mods = $$('.mod', hud)
  const HOME = { fps: ['2.5%', '4%'], xyz: ['2.5%', '14%'], clock: ['86%', '4%'], keys: ['80%', '58%'] }
  const key = (k) => $(`kbd[data-k="${k}"]`, hud)
  /** keeps a box inside the picture */
  const keep = (m) => {
    if (!m.offsetWidth) return
    m.style.left = `${(Math.max(0, Math.min(m.offsetLeft, hud.clientWidth - m.offsetWidth - 8)) / hud.clientWidth) * 100}%`
    m.style.top = `${(Math.max(0, Math.min(m.offsetTop, hud.clientHeight - m.offsetHeight - 8)) / hud.clientHeight) * 100}%`
  }
  const place = () => mods.forEach((m) => (([m.style.left, m.style.top] = HOME[m.dataset.m]), keep(m)))
  /** whole screen pixels for every letter pixel, or they would look uneven */
  const zoom = () => hud.getBoundingClientRect().width / hud.offsetWidth || 1
  const fit = () => hud.style.setProperty('--px', `${Math.round((hud.clientWidth >= 860 ? 3 : 2) * zoom()) / zoom()}px`)
  new ResizeObserver(() => (fit(), mods.forEach(keep))).observe(hud)
  fit()
  place()

  for (const m of mods) {
    m.addEventListener('pointerdown', (e) => {
      const r = hud.getBoundingClientRect()
      const z = zoom()
      const dx = (e.clientX - r.left) / z - m.offsetLeft
      const dy = (e.clientY - r.top) / z - m.offsetTop
      m.setPointerCapture(e.pointerId)
      m.classList.add('drag')
      const move = (e) => {
        m.style.left = `${(e.clientX - r.left) / z - dx}px`
        m.style.top = `${(e.clientY - r.top) / z - dy}px`
        keep(m)
      }
      const end = () => (m.removeEventListener('pointermove', move), m.classList.remove('drag'))
      m.addEventListener('pointermove', move)
      m.addEventListener('pointerup', end, { once: true })
      m.addEventListener('pointercancel', end, { once: true })
    })
  }

  const clicks = { l: [], r: [] }
  const cps = () => {
    for (const b of ['l', 'r']) {
      clicks[b] = clicks[b].filter((t) => performance.now() - t < 1000)
      const t = `${clicks[b].length} CPS`
      pixels($(`#cps${b}`), t)
    }
  }
  hud.addEventListener('contextmenu', (e) => e.preventDefault())
  hud.addEventListener('pointerdown', (e) => {
    const b = e.button === 2 ? 'r' : e.button === 0 ? 'l' : ''
    if (!b) return
    clicks[b].push(performance.now())
    key(b).classList.add('down')
  })
  const up = () => (key('l').classList.remove('down'), key('r').classList.remove('down'))
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)

  let visible = false
  const press = (e, on) => {
    const k = e.key.toLowerCase()
    if (!'wasd '.includes(k) || e.ctrlKey || e.metaKey) return
    // Space keeps scrolling and pressing buttons: it only lights up here
    if (!on || visible) key(k).classList.toggle('down', on)
  }
  addEventListener('keydown', (e) => press(e, true))
  addEventListener('keyup', (e) => press(e, false))
  addEventListener('blur', () => $$('.down', hud).forEach((e) => e.classList.remove('down')))

  // the real frame rate of this page, only while the box is on screen
  let frames = 0
  let since = 0
  const tick = (now) => {
    if (!visible) return
    frames++
    if (now - since >= 500) {
      if (since) pixels($('#fpsv'), String(Math.round((frames * 1000) / (now - since))))
      frames = 0
      since = now
      pixels($('#clock'), new Date().toTimeString().slice(0, 5))
      cps()
    }
    requestAnimationFrame(tick)
  }
  new IntersectionObserver(([e]) => {
    const was = visible
    visible = e.isIntersecting
    if (visible && !was) {
      since = frames = 0
      requestAnimationFrame(tick)
    }
  }, { threshold: 0.2 }).observe(hud)

  $('#mods').addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const show = (b, on) => {
      b.setAttribute('aria-pressed', on)
      const m = $(`.mod[data-m="${b.dataset.m}"]`, hud)
      m.hidden = !on
      keep(m)
    }
    if ('reset' in b.dataset) {
      for (const x of $$('[data-m]', $('#mods'))) show(x, true)
      place()
    } else show(b, b.getAttribute('aria-pressed') !== 'true')
  })
}

// ---- pictures from the game
{
  const tabs = $$('#tabs button')
  const img = $('#panel img')
  const pick = (b) => {
    for (const t of tabs) {
      t.setAttribute('aria-selected', t === b)
      t.tabIndex = t === b ? 0 : -1
    }
    img.src = `/img/${b.dataset.img}`
    img.alt = b.dataset.alt
    $('#panel figcaption').textContent = b.dataset.t
    $('#panel').setAttribute('aria-labelledby', b.id)
  }
  $('#tabs').addEventListener('click', (e) => e.target.closest('button') && pick(e.target.closest('button')))
  $('#tabs').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!d) return
    const b = tabs[(tabs.indexOf(document.activeElement) + d + tabs.length) % tabs.length]
    b.focus()
    pick(b)
  })
}

// ---- the launcher's themes and accent colours
{
  const THEMES = [
    ['Charcoal', '#0a0a0c', '#131317', '#24242b'],
    ['Black', '#000000', '#09090b', '#1c1c22'],
    ['Nord', '#1b1f27', '#242933', '#353c4a'],
    ['Ocean', '#04121f', '#0a2036', '#143558'],
    ['Emerald', '#051a0f', '#0a2b19', '#14472b'],
    ['Violet', '#14082a', '#220f42', '#381c6a']
  ]
  const ACCENTS = { Periwinkle: '#7c8cff', Lilac: '#c084fc', Pink: '#f472b6', Orange: '#fb923c', Yellow: '#facc15', Green: '#4ade80', Turquoise: '#5eead4', Blue: '#38bdf8', White: '#e5e7eb' }
  const root = document.documentElement.style
  const group = (box, items, set) =>
    box.append(
      ...items.map(([name, ...c], i) => {
        const b = document.createElement('button')
        b.setAttribute('aria-pressed', i === 0)
        b.style.setProperty('--c', c[0])
        if (c[1]) (b.style.setProperty('--p', c[1]), b.style.setProperty('--b', c[2]), (b.textContent = name))
        else (b.setAttribute('aria-label', name), (b.title = name))
        b.onclick = () => {
          for (const o of box.children) o.setAttribute('aria-pressed', o === b)
          set(c)
        }
        return b
      })
    )
  group($('#themes'), THEMES, ([bg, panel, border]) => {
    root.setProperty('--bg', bg)
    root.setProperty('--panel', panel)
    root.setProperty('--border', border)
    $('meta[name=theme-color]').content = bg
  })
  group($('#accents'), Object.entries(ACCENTS), ([a]) => root.setProperty('--accent', a))
}
