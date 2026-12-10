const headers = {
  'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'application/json; charset=utf-8',
}
const json = (status, data, extra) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } })
const secretPattern = /^[a-f0-9]{64}$/i

async function authenticated(header, password) {
  if (!header || header.length > 160) return false
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', bytes.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const expected = bytes.encode('Basic ' + btoa('informe:' + password))
  const signature = await crypto.subtle.sign('HMAC', key, expected)
  return crypto.subtle.verify('HMAC', key, signature, bytes.encode(header))
}

export async function onRequest({ request, env }) {
  if (new URL(request.url).protocol !== 'https:') return json(403, { error: 'La consulta requiere HTTPS.' })
  if (request.method !== 'GET') return json(405, { error: 'Método no permitido.' }, { Allow: 'GET' })
  // Evita una consulta provocada por otro sitio aun cuando el navegador tenga una sesión Basic.
  if (['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site'))) return json(403, { error: 'Origen no permitido.' })
  const interactive = new URL(request.url).searchParams.get('login') === '1'
  if (!secretPattern.test(env.INFRA_VIEW_SECRET ?? '') || !secretPattern.test(env.INFRA_ORIGIN_TOKEN ?? '') ||
      env.INFRA_VIEW_SECRET === env.INFRA_ORIGIN_TOKEN) {
    return json(503, { error: 'La consulta de seguridad aún no está configurada en Cloudflare Pages.' })
  }
  if (!await authenticated(request.headers.get('Authorization'), env.INFRA_VIEW_SECRET)) {
    return json(401, { error: 'Autentica la consulta de seguridad y vuelve a generar el PDF.' },
      interactive ? { 'WWW-Authenticate': 'Basic realm="TI3062-05 seguridad", charset="UTF-8"' } : {})
  }
  if (interactive) return new Response('Acceso autorizado. Vuelve a Documento técnico y pulsa Generar PDF.', {
    headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  })

  try {
    const origin = new URL(env.INFRA_ORIGIN)
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
      throw new Error('Origen inválido')
    }
    const result = await fetch(new URL('/internal/infra-status', origin), {
      headers: { 'X-Infra-Token': env.INFRA_ORIGIN_TOKEN, Accept: 'application/json', 'Cache-Control': 'no-store' },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(25000),
    })
    if (result.status === 429) return json(429, { error: 'Ya hay una consulta en curso. Vuelve a generar el PDF.' })
    if (!result.ok) throw new Error('Origen no disponible')
    const data = await result.json()
    if (!Array.isArray(data.sources)) throw new Error('Respuesta inválida')
    return json(200, data)
  } catch {
    return json(502, { error: 'Cloudflare no pudo consultar la API HTTPS de WEB-05. Verifica el origen, TLS y el servicio.' })
  }
}
