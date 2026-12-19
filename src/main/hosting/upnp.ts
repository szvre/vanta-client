import { createSocket } from 'dgram'
import { execFile } from 'child_process'
import { promisify } from 'util'
import os from 'os'
import { logger } from '../core/log'

const log = logger('upnp')

/**
 * Minimal UPnP Internet Gateway Device client: finds the router on the local network (SSDP),
 * then asks it to forward a TCP port to this PC (AddPortMapping) and for its public address.
 * This is the same thing games and torrent clients do; routers with UPnP turned off say no.
 */
interface Gateway {
  controlUrl: string
  service: string
}

let cached: { at: number; gw: Gateway } | undefined

export function localAddress(): string | undefined {
  // the IPv4 address on the network the default route uses (a private range, not a VPN/virtual one when possible)
  const cands: string[] = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      if (/vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Tailscale|ZeroTier|Hamachi/i.test(name)) continue
      cands.push(a.address)
    }
  }
  return cands.find((a) => /^192\.168\./.test(a)) ?? cands.find((a) => /^10\./.test(a)) ?? cands.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a)) ?? cands[0]
}

/** The default gateway (the router), from Windows' routing table. */
async function defaultGateway(): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)('route', ['print', '-4', '0.0.0.0'], { windowsHide: true, timeout: 5000 })
    const lan = localAddress()
    const rows = stdout
      .split(/\r?\n/)
      .map((l) => l.trim().split(/\s+/))
      .filter((c) => c[0] === '0.0.0.0' && c[1] === '0.0.0.0' && /^\d+\.\d+\.\d+\.\d+$/.test(c[2]))
    return (rows.find((c) => c[3] === lan) ?? rows[0])?.[2]
  } catch {
    return undefined
  }
}

/**
 * Asks for the router both by multicast and directly (unicast to the gateway). Windows Firewall
 * often drops the answers to multicast for apps without a rule, but lets a direct reply through.
 */
async function discover(timeoutMs = 3000): Promise<string[]> {
  const gw = await defaultGateway()
  const lan = localAddress()
  return new Promise((resolve) => {
    const found = new Set<string>()
    const sock = createSocket({ type: 'udp4', reuseAddr: true })
    const targets = ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:service:WANIPConnection:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2']
    sock.on('message', (msg) => {
      const m = /^location:\s*(.+)$/im.exec(msg.toString())
      if (m) found.add(m[1].trim())
    })
    sock.on('error', () => {})
    sock.bind({ port: 0, address: lan }, () => {
      try {
        if (lan) sock.setMulticastInterface(lan)
      } catch {
        /* default interface */
      }
      for (let round = 0; round < 2; round++) {
        setTimeout(() => {
          for (const st of targets) {
            const q = `M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`
            sock.send(q, 1900, '239.255.255.250', () => undefined)
            if (gw) sock.send(q, 1900, gw, () => undefined)
          }
        }, round * 700)
      }
    })
    setTimeout(() => {
      try {
        sock.close()
      } catch {
        /* closed */
      }
      resolve([...found])
    }, timeoutMs)
  })
}

/** Thrown when the router announces UPnP but refuses to be used (switched off in its settings). */
export class UpnpOffError extends Error {
  constructor(readonly router: string) {
    super('Automatic port forwarding (UPnP) is switched off on your router.')
  }
}

export async function routerAddress(): Promise<string | undefined> {
  return defaultGateway()
}

async function gateway(): Promise<Gateway> {
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.gw
  const locations = await discover()
  let refused: string | undefined
  for (const loc of locations) {
    try {
      const u = new URL(loc)
      // only devices on the local network
      if (!/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) continue
      const res = await fetch(loc, { signal: AbortSignal.timeout(4000) })
      if (res.status === 403 || res.status === 401) {
        refused = u.hostname
        continue
      }
      const xml = await res.text()
      for (const service of ['urn:schemas-upnp-org:service:WANIPConnection:2', 'urn:schemas-upnp-org:service:WANIPConnection:1', 'urn:schemas-upnp-org:service:WANPPPConnection:1']) {
        const i = xml.indexOf(service)
        if (i < 0) continue
        const block = xml.slice(i, xml.indexOf('</service>', i))
        const ctl = /<controlURL>([^<]+)<\/controlURL>/i.exec(block)?.[1]
        if (!ctl) continue
        const gw = { controlUrl: new URL(ctl, loc).toString(), service }
        cached = { at: Date.now(), gw }
        return gw
      }
    } catch (e) {
      log.warn(`gateway ${loc}: ${String(e)}`)
    }
  }
  if (refused) throw new UpnpOffError(refused)
  throw new Error("Your router didn't answer. Automatic port forwarding (UPnP) may be switched off in its settings.")
}

async function soap(gw: Gateway, action: string, args: Record<string, string | number>): Promise<string> {
  const body =
    `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>` +
    `<u:${action} xmlns:u="${gw.service}">` +
    Object.entries(args)
      .map(([k, v]) => `<${k}>${String(v).replace(/[<>&]/g, '')}</${k}>`)
      .join('') +
    `</u:${action}></s:Body></s:Envelope>`
  const res = await fetch(gw.controlUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${gw.service}#${action}"` },
    body,
    signal: AbortSignal.timeout(6000)
  })
  const text = await res.text()
  if (!res.ok) {
    const code = /<errorCode>(\d+)<\/errorCode>/.exec(text)?.[1]
    const desc = /<errorDescription>([^<]*)<\/errorDescription>/.exec(text)?.[1]
    throw new Error(`The router refused (${code ?? res.status}${desc ? `: ${desc}` : ''}).`)
  }
  return text
}

/** Forwards TCP `port` on the router to this PC. Returns the router's public IPv4 address. */
export async function openPort(port: number, description: string): Promise<{ publicIp?: string; lanIp: string }> {
  const lanIp = localAddress()
  if (!lanIp) throw new Error('This PC has no local network address.')
  const gw = await gateway()
  await soap(gw, 'AddPortMapping', {
    NewRemoteHost: '',
    NewExternalPort: port,
    NewProtocol: 'TCP',
    NewInternalPort: port,
    NewInternalClient: lanIp,
    NewEnabled: 1,
    NewPortMappingDescription: description,
    NewLeaseDuration: 0
  })
  let publicIp: string | undefined
  try {
    publicIp = /<NewExternalIPAddress>([^<]*)<\/NewExternalIPAddress>/.exec(await soap(gw, 'GetExternalIPAddress', {}))?.[1] || undefined
  } catch {
    publicIp = undefined
  }
  return { publicIp, lanIp }
}

export async function closePort(port: number): Promise<void> {
  try {
    const gw = await gateway()
    await soap(gw, 'DeletePortMapping', { NewRemoteHost: '', NewExternalPort: port, NewProtocol: 'TCP' })
  } catch (e) {
    log.warn(`closing port ${port}: ${String(e)}`)
  }
}

/** True for addresses that aren't reachable from the internet (the router is itself behind another network). */
export function isPrivateOrCgnat(ip: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.|0\.)/.test(ip)
}
