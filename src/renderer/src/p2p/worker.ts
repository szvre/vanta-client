/**
 * The WebRTC half of join codes (runs in a hidden window; the launcher does the TCP half).
 * Host: answers offers and accepts data channels. Joiner: makes the offer and opens one
 * reliable, ordered data channel per Minecraft TCP connection.
 */
type Msg = { t: string; sid: string; ch?: string; sdp?: string; from?: string; b?: Uint8Array; to?: string; state?: string }

const ICE: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }]
}

const peers = new Map<string, RTCPeerConnection>()
const channels = new Map<string, Map<string, RTCDataChannel>>()

// Chromium closes a data channel whose send queue passes 16 MB (a world loading over a slow
// upload can do that), so the launcher stops reading from Minecraft while the queue is long.
const HIGH = 2 * 1024 * 1024
const LOW = 512 * 1024
const paused = new Set<string>()

function send(m: Msg): void {
  window.vanta.p2pSend(m)
}

/** Waits for ICE gathering (max 4 s) so one offer/answer carries every candidate. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 4000)
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(t)
        resolve()
      }
    })
  })
}

function wire(sid: string, ch: RTCDataChannel): void {
  ch.binaryType = 'arraybuffer'
  ch.bufferedAmountLowThreshold = LOW
  ch.onbufferedamountlow = () => {
    if (paused.delete(`${sid}/${ch.label}`)) send({ t: 'resume', sid, ch: ch.label })
  }
  const map = channels.get(sid) ?? new Map<string, RTCDataChannel>()
  channels.set(sid, map)
  map.set(ch.label, ch)
  ch.onopen = () => send({ t: 'chopen', sid, ch: ch.label })
  ch.onmessage = (e) => send({ t: 'data', sid, ch: ch.label, b: new Uint8Array(e.data as ArrayBuffer) })
  ch.onclose = () => {
    map.delete(ch.label)
    paused.delete(`${sid}/${ch.label}`)
    send({ t: 'close', sid, ch: ch.label })
  }
}

function newPeer(sid: string): RTCPeerConnection {
  const pc = new RTCPeerConnection(ICE)
  peers.set(sid, pc)
  pc.onconnectionstatechange = () => send({ t: 'peer', sid, state: pc.connectionState })
  pc.ondatachannel = (e) => {
    if (e.channel.label !== 'ctl') wire(sid, e.channel)
  }
  return pc
}

function end(sid: string): void {
  peers.get(sid)?.close()
  peers.delete(sid)
  channels.delete(sid)
}

export function startP2PWorker(): void {
  window.vanta.p2pOn(async (raw) => {
    const m = raw as Msg
    try {
      switch (m.t) {
        case 'join': {
          const pc = newPeer(m.sid)
          pc.createDataChannel('ctl') // something to negotiate before the game connects
          await pc.setLocalDescription(await pc.createOffer())
          await gathered(pc)
          send({ t: 'offer-ready', sid: m.sid, sdp: pc.localDescription!.sdp })
          break
        }
        case 'remote-answer': {
          await peers.get(m.sid)?.setRemoteDescription({ type: 'answer', sdp: m.sdp! })
          break
        }
        case 'host-offer': {
          end(m.sid)
          const pc = newPeer(m.sid)
          await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp! })
          await pc.setLocalDescription(await pc.createAnswer())
          await gathered(pc)
          send({ t: 'answer-ready', sid: m.sid, to: m.from, sdp: pc.localDescription!.sdp })
          break
        }
        case 'newch': {
          const pc = peers.get(m.sid)
          if (pc) wire(m.sid, pc.createDataChannel(m.ch!, { ordered: true }))
          break
        }
        case 'data': {
          const ch = channels.get(m.sid)?.get(m.ch!)
          if (!ch || ch.readyState !== 'open') break
          ch.send(m.b as Uint8Array<ArrayBuffer>)
          const key = `${m.sid}/${m.ch}`
          if (ch.bufferedAmount > HIGH && !paused.has(key)) {
            paused.add(key)
            send({ t: 'pause', sid: m.sid, ch: m.ch })
          }
          break
        }
        case 'close':
          channels.get(m.sid)?.get(m.ch!)?.close()
          break
        case 'end':
          end(m.sid)
          break
      }
    } catch (e) {
      console.warn('p2p', m.t, e)
      if (m.t === 'join' || m.t === 'host-offer') send({ t: 'peer', sid: m.sid, state: 'failed' })
    }
  })
}
