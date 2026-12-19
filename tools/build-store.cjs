// Builds the Microsoft Store package (MSIX). The Store signs it, so Store installs show no
// SmartScreen warning. The three identity values come from Partner Center (Product management >
// Product identity) after the app name is reserved; they are read from store-identity.json:
//   { "identityName": "12345Name.VantaClient", "publisher": "CN=XXXXXXXX-...", "publisherDisplayName": "Your name" }
const { execFileSync } = require('child_process')
const { existsSync, readFileSync } = require('fs')
const { join } = require('path')
const file = join(__dirname, '..', 'store-identity.json')
if (!existsSync(file)) {
  console.error('store-identity.json is missing: copy the three values from Partner Center > Product identity.')
  process.exit(1)
}
// makeappx/makepri from the installed Windows SDK (electron-builder's bundled copy will not start on some PCs)
function kits() {
  const root = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin'
  const { readdirSync } = require('fs')
  const v = readdirSync(root).filter((d) => /^10\./.test(d) && existsSync(join(root, d, 'x64', 'makeappx.exe'))).sort().pop()
  if (!v) { console.error('Windows SDK not found: install it (winget install Microsoft.WindowsSDK.10.0.26100)'); process.exit(1) }
  return join(root, v, 'x64')
}
const id = JSON.parse(readFileSync(file, 'utf8'))
for (const k of ['identityName', 'publisher', 'publisherDisplayName'])
  if (typeof id[k] !== 'string' || !id[k]) { console.error(`store-identity.json: ${k} is missing`); process.exit(1) }
const cli = join(__dirname, '..', 'node_modules', 'electron-builder', 'cli.js')
execFileSync(process.execPath, [cli, '--win', 'appx', `-c.appx.identityName=${id.identityName}`, `-c.appx.publisher=${id.publisher}`, `-c.appx.publisherDisplayName=${id.publisherDisplayName}`],
  { stdio: 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false', ELECTRON_BUILDER_WINDOWS_KITS_PATH: kits() } })
