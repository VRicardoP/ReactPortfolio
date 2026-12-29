import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { hardenCspOnBuild as plugin } from '../../harden-csp.js'

const cspOf = html => html.match(/Content-Security-Policy" content="([^"]*)"/)[1]

describe('CSP del build', () => {
  const source = readFileSync('./index.html', 'utf8')

  it('no publica orígenes de desarrollo ni estilos inline', () => {
    const csp = cspOf(plugin.transformIndexHtml(source))
    expect(csp).not.toContain('127.0.0.1')
    expect(csp).not.toContain("style-src 'self' 'unsafe-inline'")
    expect(csp).toContain("connect-src 'self' %VITE_API_BASE_URL% %VITE_ADMIN_API_BASE_URL%;")
  })

  it('conserva un backend local configurado a propósito', () => {
    const html = source.replace('%VITE_API_BASE_URL%', 'http://127.0.0.1:8001')
    expect(cspOf(plugin.transformIndexHtml(html))).toContain("connect-src 'self' http://127.0.0.1:8001 ")
  })

  it('rompe el build si index.html cambia y ya no encuentra los orígenes', () => {
    expect(() => plugin.transformIndexHtml('<html></html>')).toThrow(/orígenes de desarrollo/)
  })
})
