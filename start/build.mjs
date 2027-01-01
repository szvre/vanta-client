// node start/build.mjs [JDK folder]: makes start/dist/vanta-start.jar
import { execFileSync } from 'child_process'
import { mkdirSync, readdirSync, rmSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
const here = dirname(fileURLToPath(import.meta.url))
const jdk = process.argv[2] ?? process.env.JAVA_HOME
const bin = (n) => (jdk ? join(jdk, 'bin', n) : n)
const out = join(here, 'build')
const src = join(here, 'src/com/vantaclient/start')
rmSync(out, { recursive: true, force: true })
mkdirSync(join(here, 'dist'), { recursive: true })
execFileSync(bin('javac'), ['--release', '17', '-d', out, ...readdirSync(src).map((f) => join(src, f))], { stdio: 'inherit' })
execFileSync(bin('jar'), ['cfe', join(here, 'dist/vanta-start.jar'), 'com.vantaclient.start.Main', '-C', out, '.'], { stdio: 'inherit' })
