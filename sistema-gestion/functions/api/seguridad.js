const PAGES_ORIGIN = 'https://ti3062-05.pages.dev'
const headers = {
  'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'application/json; charset=utf-8',
}
const json = (status, data, extra) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } })
const secretPattern = /^[a-f0-9]{64}$/i
const bytes = new TextEncoder()
const hmacKey = (secret, usages) =>
  crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usages)

async function authenticated(header, password) {
  if (!header || header.length > 160) return false
  const key = await hmacKey(password, ['sign', 'verify'])
  const expected = bytes.encode('Basic ' + btoa('informe:' + password))
  const signature = await crypto.subtle.sign('HMAC', key, expected)
  return crypto.subtle.verify('HMAC', key, signature, bytes.encode(header))
}

async function browserPermit(secret) {
  const expiry = Math.floor(Date.now() / 1000) + 60
  const scope = `v1.${expiry}.${crypto.randomUUID()}`
  const key = await hmacKey(secret, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, bytes.encode(`ti3062-inventory:GET:/internal/infra-status\n${PAGES_ORIGIN}\n${scope}`))
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
  return `${scope}.${hex}`
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url)
  if (url.origin !== PAGES_ORIGIN || ['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site'))) {
    return json(403, { error: 'Origen no permitido.' })
  }
  const interactive = request.method === 'GET' && url.searchParams.get('login') === '1'
  if (!interactive && request.method !== 'POST') return json(405, { error: 'Método no permitido.' }, { Allow: 'GET, POST' })
  if (!interactive && request.headers.get('Origin') !== PAGES_ORIGIN) return json(403, { error: 'Origen no permitido.' })
  if (!secretPattern.test(env.INFRA_VIEW_SECRET ?? '') || !secretPattern.test(env.INFRA_ORIGIN_TOKEN ?? '') ||
      env.INFRA_VIEW_SECRET === env.INFRA_ORIGIN_TOKEN) {
    return json(503, { code: 'REPORT_AUTH_CONFIGURATION', error: 'La autenticación del informe aún no está configurada en Pages.' })
  }
  if (!await authenticated(request.headers.get('Authorization'), env.INFRA_VIEW_SECRET)) {
    return json(401, { code: 'REPORT_AUTH_REQUIRED', error: 'Autentica la consulta de seguridad y vuelve a generar el PDF.' },
      interactive ? { 'WWW-Authenticate': 'Basic realm="TI3062-05 seguridad", charset="UTF-8"' } : {})
  }
  if (interactive) return new Response('Acceso autorizado. Vuelve a Documento técnico y pulsa Generar PDF.', {
    headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  })

  // Pages solo firma el permiso; no se conecta a WEB-05 ni recibe el inventario.
  return json(200, { permit: await browserPermit(env.INFRA_ORIGIN_TOKEN) })
}
