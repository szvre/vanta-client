/**
 * Mojang's logging configs make the game print log4j XML events on stdout
 * (<log4j:Event logger=".." level="INFO" thread=".." timestamp=".."><log4j:Message><![CDATA[..]]>).
 * This turns that stream back into normal "[12:00:01] [Render thread/INFO]: message" lines.
 * Plain lines (loaders that print text) pass straight through.
 */
export class Log4jParser {
  private inEvent = false
  private buf: string[] = []

  push(line: string): { text: string; level: string }[] {
    const out: { text: string; level: string }[] = []
    if (!this.inEvent && line.trimStart().startsWith('<log4j:Event')) {
      this.inEvent = true
      this.buf = [line]
      if (line.includes('</log4j:Event>')) out.push(...this.flush())
      return out
    }
    if (this.inEvent) {
      this.buf.push(line)
      if (line.includes('</log4j:Event>')) out.push(...this.flush())
      if (this.buf.length > 2000) out.push(...this.flush())
      return out
    }
    out.push({ text: line, level: /\bERROR\b|Exception/.test(line) ? 'ERROR' : /\bWARN\b/.test(line) ? 'WARN' : 'INFO' })
    return out
  }

  private flush(): { text: string; level: string }[] {
    const xml = this.buf.join('\n')
    this.inEvent = false
    this.buf = []
    const attr = (n: string) => new RegExp(`${n}="([^"]*)"`).exec(xml)?.[1] ?? ''
    const cdata = (tag: string) => {
      const m = new RegExp(`<log4j:${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></log4j:${tag}>`).exec(xml)
      return m?.[1]
    }
    const level = attr('level') || 'INFO'
    const ts = Number(attr('timestamp'))
    const time = Number.isFinite(ts) && ts > 0 ? new Date(ts).toTimeString().slice(0, 8) : ''
    const msg = cdata('Message') ?? ''
    const thr = cdata('Throwable')
    const head = `[${time}] [${attr('thread')}/${level}]: ${msg}`
    const lines = [{ text: head, level }]
    if (thr) for (const l of thr.split(/\r?\n/)) if (l.trim()) lines.push({ text: l, level })
    return lines
  }
}
