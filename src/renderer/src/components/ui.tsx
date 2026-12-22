import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useStore } from '../lib/store'
import { api } from '../lib/api'
import { cls } from '../lib/format'

export function VantaMark({ size = 22, className }: { size?: number; className?: string }) {
  // Two sharp, flat-cut chevrons: a "V" that reads as a vanishing point.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="vg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--accent) 55%, white)" />
        </linearGradient>
      </defs>
      <path d="M4 6.5 H8.8 L16 20.2 L23.2 6.5 H28 L16 27.5 Z" fill="url(#vg)" />
      <path d="M10.8 6.5 H13.5 L16 11.4 L18.5 6.5 H21.2 L16 16.6 Z" fill="currentColor" fillOpacity="0.92" />
    </svg>
  )
}

export function Modal({ title, icon, onClose, children, footer, size }: { title: ReactNode; icon?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'wide' | 'xwide' }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cls('modal', size)} role="dialog" aria-modal>
        <div className="modal-head">
          {icon}
          <h2 className="grow">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ title, body, confirmLabel, danger, onConfirm }: { title: string; body: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void }) {
  const { closeModal } = useStore()
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title={title}
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button
            className={cls('btn', danger ? 'danger solid' : 'primary')}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
                closeModal()
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy && <span className="spinner" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="muted">{body}</div>
    </Modal>
  )
}

export function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <div role="switch" aria-checked={on} className={cls('toggle', on && 'on', disabled && 'disabled')} onClick={() => !disabled && onChange(!on)} />
}

export function Slider({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const p = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      className="slider"
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ['--p' as string]: `${p}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={cls(o.v === value && 'on')} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Progress({ done, total, indeterminate }: { done: number; total: number; indeterminate?: boolean }) {
  const pct = total > 0 ? Math.min(100, (done / total) * 100) : 0
  return (
    <div className={cls('bar', (indeterminate || total === 0) && 'indeterminate')}>
      <i style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <div style={{ maxWidth: 420 }}>{children}</div>}
      {action}
    </div>
  )
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  const I = kind === 'warn' ? AlertTriangle : kind === 'bad' ? XCircle : kind === 'ok' ? CheckCircle2 : Info
  return (
    <div className={cls('notice', kind)}>
      <I size={16} />
      <div>{children}</div>
    </div>
  )
}

export function Toasts() {
  const { toasts, dismiss } = useStore()
  return (
    <div className="toasts">
      {toasts.map((t) => {
        const I = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? XCircle : Info
        return (
          <div key={t.id} className={cls('toast', t.kind)} onClick={() => dismiss(t.id)}>
            <I size={18} style={{ flex: 'none', marginTop: 1 }} />
            <div className="grow">
              <div className="t">{t.title}</div>
              {t.body && <div className="b">{t.body}</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ---------- context menu ----------
export interface MenuItem {
  label?: string
  icon?: ReactNode
  danger?: boolean
  onClick?: () => void
  sep?: boolean
  disabled?: boolean
}

export function useContextMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', close)
    }
  }, [menu])
  const open = (e: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }, items: MenuItem[]) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, items })
  }
  const node = menu ? <ContextMenu {...menu} onClose={() => setMenu(null)} /> : null
  return { open, node }
}

function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // the interface size setting zooms the page: the mouse and the window are measured in real pixels,
  // the menu's own position in zoomed ones
  const zoom = Number(document.documentElement.style.zoom) || 1
  const [pos, setPos] = useState({ x: x / zoom, y: y / zoom })
  useLayoutEffect(() => {
    const r = ref.current
    if (!r) return
    const max = (win: number, own: number) => Math.max(8, win / zoom - own - 8)
    setPos({ x: Math.min(x / zoom, max(window.innerWidth, r.offsetWidth)), y: Math.min(y / zoom, max(window.innerHeight, r.offsetHeight)) })
  }, [x, y, zoom])
  return (
    <div className="ctx" ref={ref} style={{ left: pos.x, top: pos.y }} onMouseDown={(e) => e.stopPropagation()}>
      {items.map((it, i) =>
        it.sep ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            className={cls(it.danger && 'danger')}
            disabled={it.disabled}
            onClick={() => {
              onClose()
              it.onClick?.()
            }}
          >
            {it.icon}
            {it.label}
          </button>
        )
      )}
    </div>
  )
}

// ---------- skin head (drawn locally from the skin texture: no third-party avatar service) ----------
const headCache = new Map<string, string>()

export function SkinHead({ skinUrl, size = 34, className }: { skinUrl?: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | undefined>(skinUrl ? headCache.get(skinUrl) : undefined)
  useEffect(() => {
    let dead = false
    if (!skinUrl) return
    if (headCache.has(skinUrl)) {
      setSrc(headCache.get(skinUrl))
      return
    }
    api
      .textureData(skinUrl)
      .then((data) => {
        const img = new Image()
        img.onload = () => {
          const c = document.createElement('canvas')
          c.width = 64
          c.height = 64
          const g = c.getContext('2d')!
          g.imageSmoothingEnabled = false
          g.drawImage(img, 8, 8, 8, 8, 0, 0, 64, 64)
          g.drawImage(img, 40, 8, 8, 8, 0, 0, 64, 64) // hat layer
          const url = c.toDataURL()
          headCache.set(skinUrl, url)
          if (!dead) setSrc(url)
        }
        img.src = data
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [skinUrl])
  return src ? (
    <img className={cls('head', className)} src={src} style={{ width: size, height: size }} alt="" />
  ) : (
    <div className={cls('head', className)} style={{ width: size, height: size, background: 'linear-gradient(135deg,#6b4f3a,#3b2a1e)' }} />
  )
}
