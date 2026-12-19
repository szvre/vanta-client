import { describe, expect, it } from 'vitest'
import { Log4jParser } from '../src/main/minecraft/log4j'

describe('Log4jParser', () => {
  it('turns XML events into readable lines, with throwables', () => {
    const p = new Log4jParser()
    const lines = [
      '<log4j:Event logger="Vanta" timestamp="1797465408689" level="WARN" thread="Render thread">',
      '  <log4j:Message><![CDATA[Something odd]]></log4j:Message>',
      '  <log4j:Throwable><![CDATA[java.lang.RuntimeException: boom',
      '\tat a.b.C.d(C.java:1)',
      ']]></log4j:Throwable>',
      '</log4j:Event>'
    ]
    const out = lines.flatMap((l) => p.push(l))
    expect(out[0].level).toBe('WARN')
    expect(out[0].text).toMatch(/\[Render thread\/WARN\]: Something odd$/)
    expect(out.some((o) => o.text.includes('RuntimeException: boom'))).toBe(true)
  })
  it('passes plain lines through and classifies them', () => {
    const p = new Log4jParser()
    expect(p.push('hello')[0]).toEqual({ text: 'hello', level: 'INFO' })
    expect(p.push('[main/ERROR]: bad')[0].level).toBe('ERROR')
  })
})
