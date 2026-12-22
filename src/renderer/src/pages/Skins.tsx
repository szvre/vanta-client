import { useEffect, useRef, useState } from 'react'
import { SkinViewer, IdleAnimation, WalkingAnimation } from 'skinview3d'
import { Check, CloudUpload, Plus, RotateCw, Trash2, UserPlus, X } from 'lucide-react'
import type { SkinPreset } from '@shared/types'
import { api, on } from '../lib/api'
import { useStore } from '../lib/store'
import { cls } from '../lib/format'
import { Confirm, Modal, Notice, Seg } from '../components/ui'
import { SignIn } from '../dialogs/SignIn'

/** What is picked on the right: a skin (current or a saved one) and a cape choice. */
type SkinPick = { kind: 'account' } | { kind: 'preset'; id: string }
type CapePick = { kind: 'current' } | { kind: 'none' } | { kind: 'official'; id: string } | { kind: 'vanta'; presetId: string }

export function Skins() {
  const { accounts, openModal, run, notify } = useStore()
  const account = accounts.accounts.find((a) => a.id === accounts.activeId)
  const [tab, setTab] = useState<'skins' | 'capes'>('skins')
  const [presets, setPresets] = useState<SkinPreset[]>([])
  const [skinPick, setSkinPick] = useState<SkinPick>({ kind: 'account' })
  const [capePick, setCapePick] = useState<CapePick>({ kind: 'current' })
  const [accountSkin, setAccountSkin] = useState<string>()
  const [skinData, setSkinData] = useState<string>()
  const [capeData, setCapeData] = useState<string | null>(null)
  const [variant, setVariant] = useState<'classic' | 'slim'>('classic')
  const [walking, setWalking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [localCape, setLocalCape] = useState(false)
  const [skinThumbs, setSkinThumbs] = useState<Record<string, string>>({})
  const [capeImgs, setCapeImgs] = useState<Record<string, string>>({})
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<SkinViewer | undefined>(undefined)

  const reload = async () => {
    const list = await api.skinPresets()
    setPresets(list)
    const t: Record<string, string> = {}
    const c: Record<string, string> = {}
    // each picture on its own: one unreadable file must not blank the others
    await Promise.all(
      list.map(async (p) => {
        t[p.id] = await api.skinFileData(p.skinFile).catch(() => '')
        if (p.capeFile) c[`vanta:${p.id}`] = await api.skinFileData(p.capeFile).catch(() => '')
      })
    )
    setSkinThumbs(t)
    setCapeImgs((old) => ({ ...old, ...c }))
    setLocalCape(await api.localCapeActive().catch(() => false))
  }
  useEffect(() => {
    void reload()
    // skins added, removed or worn in the game's Wardrobe show here at once
    return on('skins', () => void reload())
  }, [])

  // the account's skin and its official cape pictures
  useEffect(() => {
    let dead = false
    void (async () => {
      if (!account?.skinUrl) return setAccountSkin(undefined)
      try {
        const s = await api.textureData(account.skinUrl)
        const c: Record<string, string> = {}
        for (const cape of account.capes ?? []) c[`official:${cape.id}`] = await api.textureData(cape.url)
        if (!dead) {
          setAccountSkin(s)
          setCapeImgs((old) => ({ ...old, ...c }))
        }
      } catch (e) {
        notify('error', 'Could not load your skin', (e as Error).message)
      }
    })()
    return () => {
      dead = true
    }
  }, [account, notify])

  const pickedPreset = skinPick.kind === 'preset' ? presets.find((p) => p.id === skinPick.id) : undefined
  const activeOfficial = account?.capes?.find((c) => c.active)

  // what the 3D preview shows: the picked skin wearing the picked cape
  useEffect(() => {
    if (skinPick.kind === 'account') {
      setSkinData(accountSkin)
      setVariant(account?.skinVariant ?? 'classic')
    } else if (pickedPreset) {
      setSkinData(skinThumbs[pickedPreset.id])
      setVariant(pickedPreset.variant)
    }
  }, [skinPick, accountSkin, pickedPreset, skinThumbs, account])
  useEffect(() => {
    const cur = activeOfficial ? capeImgs[`official:${activeOfficial.id}`] : undefined
    setCapeData(
      capePick.kind === 'current' ? (cur ?? null) : capePick.kind === 'none' ? null : capePick.kind === 'official' ? (capeImgs[`official:${capePick.id}`] ?? null) : (capeImgs[`vanta:${capePick.presetId}`] ?? null)
    )
  }, [capePick, capeImgs, activeOfficial])

  // 3D viewer
  useEffect(() => {
    if (!canvas.current) return
    const v = new SkinViewer({ canvas: canvas.current, width: 340, height: 460, zoom: 0.82, fov: 45 })
    v.autoRotate = false
    v.controls.enableZoom = true
    v.background = null
    v.globalLight.intensity = 3
    v.cameraLight.intensity = 0.6
    v.animation = new IdleAnimation()
    viewer.current = v
    // follow the box so the player stays centred in narrow windows
    const box = canvas.current.parentElement
    const ro = box ? new ResizeObserver(() => { const w = Math.max(160, Math.floor(box.clientWidth)); v.setSize(w, 460) }) : undefined
    if (box && ro) ro.observe(box)
    return () => { ro?.disconnect(); v.dispose() }
  }, [])
  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (skinData) void v.loadSkin(skinData, { model: variant === 'slim' ? 'slim' : 'default' })
    else v.resetSkin()
  }, [skinData, variant])
  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (capeData) void v.loadCape(capeData)
    else v.resetCape()
  }, [capeData])
  useEffect(() => {
    if (viewer.current) viewer.current.animation = walking ? new WalkingAnimation() : new IdleAnimation()
  }, [walking])
  // the capes tab turns the player round so the cape is in view
  useEffect(() => {
    const v = viewer.current
    if (v) v.playerObject.rotation.y = tab === 'capes' ? Math.PI * 0.85 : 0.35
  }, [tab])

  const turn = () => {
    const v = viewer.current
    if (v) v.playerObject.rotation.y += Math.PI
  }

  // ---------------- the one action button ----------------
  const skinIsCurrent = skinPick.kind === 'account'
  const capeIsCurrent =
    capePick.kind === 'current' ||
    (capePick.kind === 'none' && !activeOfficial && !localCape) ||
    (capePick.kind === 'official' && activeOfficial?.id === capePick.id)
  const applySkin = async () => {
    if (!account || !pickedPreset) return
    setBusy(true)
    await run(() => api.applySkin(account.id, pickedPreset.id), `${pickedPreset.name} is now your skin`)
    setBusy(false)
    setSkinPick({ kind: 'account' })
  }
  const wearCape = async () => {
    if (!account) return
    setBusy(true)
    if (capePick.kind === 'none') {
      await run(async () => {
        if (activeOfficial) await api.setOfficialCape(account.id, null)
        if (localCape) await api.setLocalCape(null)
        setLocalCape(false)
      }, 'Cape off')
    } else if (capePick.kind === 'official') {
      await run(async () => {
        await api.setOfficialCape(account.id, capePick.id)
        if (localCape) await api.setLocalCape(null)
        setLocalCape(false)
      }, 'Cape changed: everyone sees it')
    } else if (capePick.kind === 'vanta') {
      await run(async () => (await api.setLocalCape(capePick.presetId), setLocalCape(true)), 'Vanta cape on: only you see it in game')
    }
    setBusy(false)
    setCapePick({ kind: 'current' })
  }

  // custom uploaded (Vanta) capes were removed: only the account's official capes
  const vantaCapes: typeof presets = []

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Skin & Cape</h1>
          <div className="sub">{account ? `Signed in as ${account.name}` : 'Sign in to change the skin and cape on your account.'}</div>
        </div>
        <Seg
          value={tab}
          onChange={setTab}
          options={[
            { v: 'skins', label: 'Skins' },
            { v: 'capes', label: 'Capes' }
          ]}
        />
      </div>

      <div className="skin-layout">
        <div className="col" style={{ gap: 10 }}>
          <div className="skin-stage">
            <canvas ref={canvas} />
            {!skinData && (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }} className="muted">
                {skinPick.kind === 'account' && !account ? 'Sign in to see your skin' : 'Loading…'}
              </div>
            )}
          </div>
          <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
            <button className="btn sm" onClick={turn}>
              <RotateCw size={14} /> Turn around
            </button>
            <button className={cls('btn sm', walking && 'primary')} onClick={() => setWalking((w) => !w)}>
              Walk
            </button>
          </div>
        </div>

        <div className="col" style={{ gap: 14 }}>
          {!account && (
            <div className="card row fit">
              <span className="muted grow">Sign in with Microsoft to apply skins and capes to your account. You can still save and preview skins.</span>
              <button className="btn" onClick={() => openModal(<SignIn />)}>
                <UserPlus size={14} /> Sign in
              </button>
            </div>
          )}

          {tab === 'skins' ? (
            <>
              <div className="wardrobe-grid">
                {account && (
                  <Tile on={skinPick.kind === 'account'} onClick={() => setSkinPick({ kind: 'account' })} label="Current skin" tag="Wearing" tagOk>
                    {accountSkin ? <Figure skin={accountSkin} /> : <div className="skeleton figure-skel" />}
                  </Tile>
                )}
                {presets.map((p) => (
                  <Tile
                    key={p.id}
                    on={skinPick.kind === 'preset' && skinPick.id === p.id}
                    onClick={() => setSkinPick({ kind: 'preset', id: p.id })}
                    label={p.name}
                    tag={p.variant === 'slim' ? 'Slim' : 'Classic'}
                    onDelete={() =>
                      openModal(
                        <Confirm
                          title={`Delete ${p.name}?`}
                          body="It is removed from Vanta. The skin on your account doesn't change."
                          confirmLabel="Delete"
                          danger
                          onConfirm={() => run(async () => (await api.deleteSkinPreset(p.id), setSkinPick({ kind: 'account' }), await reload()))}
                        />
                      )
                    }
                  >
                    {skinThumbs[p.id] ? <Figure skin={skinThumbs[p.id]} /> : <div className="skeleton figure-skel" />}
                  </Tile>
                ))}
                <button className="wardrobe-tile add" onClick={() => openModal(<AddPreset onDone={reload} />)}>
                  <Plus size={22} />
                  <span>Add a skin</span>
                </button>
              </div>
              <div className="wardrobe-bar">
                <span className="grow muted">
                  {skinIsCurrent ? 'Pick a skin to try it on.' : `Previewing ${pickedPreset?.name ?? ''}. Nothing changes until you apply it.`}
                </span>
                {account?.skinUrl && skinIsCurrent && (
                  <button className="btn ghost sm" onClick={() => run(async () => (await api.saveCurrentSkin(account.id, `${account.name} skin`), await reload()), 'Saved to your skins')}>
                    Save a copy
                  </button>
                )}
                {account && skinIsCurrent && (
                  <button
                    className="btn ghost sm"
                    onClick={() =>
                      openModal(
                        <Confirm
                          title="Go back to a default skin?"
                          body="Your account gets a default Minecraft skin. Save a copy of your current one first if you want it back."
                          confirmLabel="Use default skin"
                          danger
                          onConfirm={async () => void (await run(() => api.resetSkin(account.id), 'Skin reset'))}
                        />
                      )
                    }
                  >
                    Default skin
                  </button>
                )}
                <button className="btn primary" disabled={!account || skinIsCurrent || busy} onClick={applySkin}>
                  {busy ? <span className="spinner" /> : <CloudUpload size={15} />} Apply skin
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="wardrobe-grid">
                <Tile on={capePick.kind === 'none'} onClick={() => setCapePick({ kind: 'none' })} label="No cape" tag={!activeOfficial && !localCape ? 'Wearing' : undefined} tagOk>
                  {(skinData ?? accountSkin) ? <Figure skin={(skinData ?? accountSkin)!} back /> : <X size={26} className="muted" />}
                </Tile>
                {(account?.capes ?? []).map((c) => (
                  <Tile key={c.id} on={capePick.kind === 'official' && capePick.id === c.id} onClick={() => setCapePick({ kind: 'official', id: c.id })} label={c.alias} tag={c.active ? 'Wearing' : 'Official'} tagOk={c.active}>
                    {(skinData ?? accountSkin) ? <Figure skin={(skinData ?? accountSkin)!} cape={capeImgs[`official:${c.id}`]} back /> : <div className="skeleton figure-skel" />}
                  </Tile>
                ))}
                {vantaCapes.map((p) => (
                  <Tile key={p.id} on={capePick.kind === 'vanta' && capePick.presetId === p.id} onClick={() => setCapePick({ kind: 'vanta', presetId: p.id })} label={p.name} tag="Only you">
                    {(skinData ?? accountSkin) ? <Figure skin={(skinData ?? accountSkin)!} cape={capeImgs[`vanta:${p.id}`]} back /> : <div className="skeleton figure-skel" />}
                  </Tile>
                ))}
              </div>
              {account && (account.capes ?? []).length === 0 && vantaCapes.length === 0 && (
                <div className="hint">This account owns no capes. Capes come from Minecraft events, Minecraft Live and promotions.</div>
              )}
              <div className="wardrobe-bar">
                <span className="grow muted">
                  {capeIsCurrent ? 'Your account\'s capes: everyone sees the one you wear.' : 'Previewing on your skin. Nothing changes until you wear it.'}
                </span>
                <button className="btn primary" disabled={!account || capeIsCurrent || busy} onClick={wearCape}>
                  {busy ? <span className="spinner" /> : <Check size={15} />} Wear cape
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** A picture tile in the wardrobe grid. */
function Tile({ on, onClick, label, tag, tagOk, onDelete, children }: { on: boolean; onClick: () => void; label: string; tag?: string; tagOk?: boolean; onDelete?: () => void; children: React.ReactNode }) {
  return (
    <div className={cls('wardrobe-tile', on && 'on')} onClick={onClick}>
      {onDelete && (
        <button
          className="tile-del"
          title="Delete"
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
        >
          <Trash2 size={13} />
        </button>
      )}
      <div className="figure-box">{children}</div>
      <div className="ellipsis tile-name">{label}</div>
      {tag && <span className={cls('chip', tagOk && 'ok')}>{tag}</span>}
    </div>
  )
}

/**
 * A flat picture of a skin, front or back, drawn from the texture; from the back it wears
 * the cape (the cape's outer picture, 10x16, over the shoulders) like in game.
 */
function Figure({ skin, cape, back }: { skin: string; cape?: string; back?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let dead = false
    const load = (src: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = rej
        i.src = src
      })
    void (async () => {
      const img = await load(skin).catch(() => undefined)
      const capeImg = cape ? await load(cape).catch(() => undefined) : undefined
      const c = ref.current
      if (!img || !c || dead) return
      const g = c.getContext('2d')!
      g.imageSmoothingEnabled = false
      g.clearRect(0, 0, c.width, c.height)
      const s = 4
      const legacy = img.height === 32
      const part = (sx: number, sy: number, w: number, h: number, dx: number, dy: number, flip = false) => {
        g.save()
        if (flip) {
          g.translate((dx + w) * s, dy * s)
          g.scale(-1, 1)
          g.drawImage(img, sx, sy, w, h, 0, 0, w * s, h * s)
        } else g.drawImage(img, sx, sy, w, h, dx * s, dy * s, w * s, h * s)
        g.restore()
      }
      if (!back) {
        part(8, 8, 8, 8, 4, 0)
        part(40, 8, 8, 8, 4, 0)
        part(20, 20, 8, 12, 4, 8)
        part(44, 20, 4, 12, 0, 8)
        if (legacy) part(44, 20, 4, 12, 12, 8, true)
        else part(36, 52, 4, 12, 12, 8)
        part(4, 20, 4, 12, 4, 20)
        if (legacy) part(4, 20, 4, 12, 8, 20, true)
        else part(20, 52, 4, 12, 8, 20)
      } else {
        // seen from behind: the left side of the body is on the viewer's left
        part(24, 8, 8, 8, 4, 0)
        part(56, 8, 8, 8, 4, 0)
        part(32, 20, 8, 12, 4, 8)
        if (legacy) part(52, 20, 4, 12, 0, 8, true)
        else part(44, 52, 4, 12, 0, 8)
        part(52, 20, 4, 12, 12, 8)
        if (legacy) part(12, 20, 4, 12, 4, 20, true)
        else part(28, 52, 4, 12, 4, 20)
        part(12, 20, 4, 12, 8, 20)
        if (capeImg) {
          const k = capeImg.width / 64
          g.drawImage(capeImg, 1 * k, 1 * k, 10 * k, 16 * k, 3 * s, 8 * s, 10 * s, 16 * s)
        }
      }
    })()
    return () => {
      dead = true
    }
  }, [skin, cape, back])
  return <canvas ref={ref} width={64} height={128} className="figure" />
}

function AddPreset({ onDone }: { onDone: () => void }) {
  const { closeModal } = useStore()
  const [skin, setSkin] = useState<string>()
  const [cape, setCape] = useState<string>()
  const [name, setName] = useState('')
  const [variant, setVariant] = useState<'classic' | 'slim'>('classic')
  const [err, setErr] = useState('')
  return (
    <Modal
      title="Upload a skin"
      onClose={closeModal}
      footer={
        <>
          <button className="btn ghost" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!skin}
            onClick={async () => {
              try {
                await api.addSkinPreset(name || skin!.split(/[\\/]/).pop()!.replace(/\.png$/i, ''), variant, skin!, cape)
                onDone()
                closeModal()
              } catch (e) {
                setErr((e as Error).message)
              }
            }}
          >
            Save preset
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 14 }}>
        {err && <Notice kind="bad">{err}</Notice>}
        <div className="field">
          <label>Skin file (PNG, 64×64 or 64×32)</label>
          <div className="row">
            <input className="input" readOnly value={skin ?? ''} placeholder="No file chosen" />
            <button className="btn" onClick={async () => setSkin((await api.pickFile('png')) ?? skin)}>
              Choose…
            </button>
          </div>
        </div>
        <div className="field">
          <label>Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="My skin" />
        </div>
        <div className="field">
          <label>Arm model</label>
          <Seg
            value={variant}
            onChange={setVariant}
            options={[
              { v: 'classic', label: 'Classic (wide arms)' },
              { v: 'slim', label: 'Slim (thin arms)' }
            ]}
          />
        </div>
        <div className="field">
          <label>Cape image (optional, local only)</label>
          <div className="row">
            <input className="input" readOnly value={cape ?? ''} placeholder="No cape" />
            <button className="btn" onClick={async () => setCape((await api.pickFile('png')) ?? cape)}>
              Choose…
            </button>
          </div>
          <div className="hint">Shown in the preview and, with the Vanta client, on your own player only.</div>
        </div>
        <div className="hint">Saving keeps the skin on this PC. Use "Apply to account" afterwards to change your real Minecraft skin.</div>
      </div>
    </Modal>
  )
}
