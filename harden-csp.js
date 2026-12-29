// Backends de desarrollo que el build quita de connect-src: publicados, dejarían que
// la página conectase al 127.0.0.1 del visitante. Se retiran por su texto exacto para
// no tocar un VITE_API_BASE_URL local, y si no aparecen el build falla.
const DEV_CONNECT_ORIGINS = ' http://127.0.0.1:8000 http://127.0.0.1:8001 ws://127.0.0.1:8000 ws://127.0.0.1:8001'

// Build-only: harden the production CSP by dropping 'unsafe-inline' from style-src.
// The dev server needs it (Vite HMR injects <style> tags), so it stays in the source
// index.html and is only stripped from the built dist/index.html. React inline style
// props set element.style via the CSSOM, which CSP's style-src does not govern, so
// the app still renders correctly without it in production. (DT-104)
export const hardenCspOnBuild = {
  name: 'harden-csp-on-build',
  apply: 'build',
  transformIndexHtml(html) {
    if (!html.includes(DEV_CONNECT_ORIGINS)) {
      throw new Error('harden-csp-on-build: connect-src de index.html ya no lleva los orígenes de desarrollo esperados')
    }
    return html
      .replace("style-src 'self' 'unsafe-inline'", "style-src 'self'")
      .replace(DEV_CONNECT_ORIGINS, '')
  },
}
