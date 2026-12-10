const headers = {
  'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'application/json; charset=utf-8',
}
const json = (status, data, extra) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } })
const secretPattern = /^[a-f0-9]{64}$/i
const failure = (code, error, upstreamStatus, status = 502) =>
  json(status, { code, error, ...(upstreamStatus === undefined ? {} : { upstreamStatus }) })

const upstreamFailures = {
  401: ['ORIGIN_UNAUTHORIZED', 'El origen no autorizó la consulta. Comprueba que INFRA_ORIGIN_TOKEN y HSL_ORIGIN_TOKEN coincidan y que Nginx reenvíe X-Infra-Token.'],
  403: ['ORIGIN_FORBIDDEN', 'El origen rechazó la solicitud. Revisa el vhost o las reglas de acceso para la ruta de la API.'],
  404: ['ORIGIN_ROUTE_MISSING', 'El vhost HTTPS consultado no sirve /internal/infra-status. Comprueba el server_name y el include de Nginx.'],
  429: ['ORIGIN_BUSY', 'Ya hay una consulta en curso. Vuelve a generar el PDF.'],
  502: ['ORIGIN_BAD_GATEWAY', 'El proxy del origen recibió una respuesta inválida. Comprueba la API local y proxy_pass en Nginx.'],
  503: ['ORIGIN_SERVICE_UNAVAILABLE', 'El origen no pudo completar la consulta. Revisa el estado y los registros de la API en WEB-05.'],
  504: ['ORIGIN_GATEWAY_TIMEOUT', 'El proxy del origen agotó su tiempo de espera. Revisa los tiempos de la API y Nginx.'],
  521: ['ORIGIN_CONNECTION_REFUSED', 'Cloudflare no pudo abrir la conexión con el origen. Comprueba Nginx y el puerto HTTPS.'],
  522: ['ORIGIN_CONNECTION_TIMEOUT', 'Cloudflare agotó el tiempo de conexión al origen. Comprueba que el DNS resuelva a WEB-05 y que su HTTPS sea accesible desde Cloudflare.'],
  523: ['ORIGIN_UNREACHABLE', 'Cloudflare no pudo alcanzar la dirección del origen. Comprueba los registros DNS y el enrutamiento.'],
  524: ['ORIGIN_RESPONSE_TIMEOUT', 'Cloudflare conectó al origen, pero no recibió una respuesta HTTP a tiempo. Revisa Nginx y la API.'],
  525: ['ORIGIN_TLS_HANDSHAKE', 'Falló la negociación TLS con el origen. Comprueba el vhost, el SNI y el certificado del nombre DNS.'],
  526: ['ORIGIN_TLS_CERTIFICATE', 'El certificado del origen no pasó la validación. Comprueba el nombre DNS, la vigencia y la cadena de confianza.'],
  530: ['ORIGIN_CLOUDFLARE_ERROR', 'Cloudflare devolvió un error de resolución o acceso al origen. Comprueba que el registro del origen sea público y, si no necesitas el proxy DNS, que esté en modo Solo DNS.'],
}

async function authenticated(header, password) {
  if (!header || header.length > 160) return false
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', bytes.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const expected = bytes.encode('Basic ' + btoa('informe:' + password))
  const signature = await crypto.subtle.sign('HMAC', key, expected)
  return crypto.subtle.verify('HMAC', key, signature, bytes.encode(header))
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url)
  if (url.protocol !== 'https:') return json(403, { error: 'La consulta requiere HTTPS.' })
  if (request.method !== 'GET') return json(405, { error: 'Método no permitido.' }, { Allow: 'GET' })
  // Evita una consulta provocada por otro sitio aun cuando el navegador tenga una sesión Basic.
  if (['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site'))) return json(403, { error: 'Origen no permitido.' })
  const interactive = url.searchParams.get('login') === '1'
  if (!secretPattern.test(env.INFRA_VIEW_SECRET ?? '') || !secretPattern.test(env.INFRA_ORIGIN_TOKEN ?? '') ||
      env.INFRA_VIEW_SECRET === env.INFRA_ORIGIN_TOKEN) {
    return failure('REPORT_AUTH_CONFIGURATION', 'La consulta de seguridad aún no está configurada en Cloudflare Pages.', undefined, 503)
  }
  if (!await authenticated(request.headers.get('Authorization'), env.INFRA_VIEW_SECRET)) {
    return json(401, { code: 'REPORT_AUTH_REQUIRED', error: 'Autentica la consulta de seguridad y vuelve a generar el PDF.' },
      interactive ? { 'WWW-Authenticate': 'Basic realm="TI3062-05 seguridad", charset="UTF-8"' } : {})
  }
  if (interactive) return new Response('Acceso autorizado. Vuelve a Documento técnico y pulsa Generar PDF.', {
    headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  })

  let origin
  try { origin = new URL(env.INFRA_ORIGIN) } catch { /* Validado a continuación. */ }
  if (origin?.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || origin.origin === url.origin) {
    return failure('ORIGIN_CONFIGURATION', 'INFRA_ORIGIN debe ser el origen HTTPS de WEB-05, sin ruta, parámetros ni credenciales, y distinto de Pages.', undefined, 503)
  }
  // URL normaliza las distintas notaciones de IPv4; IPv6 conserva los corchetes.
  if (origin.hostname.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(origin.hostname)) {
    return failure('ORIGIN_IP_LITERAL', 'Cloudflare Workers no admite fetch a direcciones IP directas. Configura INFRA_ORIGIN con un nombre DNS de WEB-05 y un certificado HTTPS válido para ese nombre.', undefined, 503)
  }

  const deadline = AbortSignal.timeout(25000)
  const startedAt = Date.now()
  let result
  try {
    result = await fetch(new URL('/internal/infra-status', origin), {
      headers: { 'X-Infra-Token': env.INFRA_ORIGIN_TOKEN, Accept: 'application/json', 'Cache-Control': 'no-store' },
      // No se sigue ninguna redirección ni se necesita fetch_redirect_error.
      redirect: 'manual', cf: { cacheTtl: 0 }, signal: deadline,
    })
  } catch {
    return deadline.aborted
      ? failure('ORIGIN_DEADLINE', 'La consulta HTTPS a WEB-05 excedió 25 segundos.', undefined, 504)
      : failure('ORIGIN_FETCH_FAILED', 'Workers no recibió una respuesta HTTP de WEB-05. El runtime no distingue aquí entre DNS, conexión y TLS. Comprueba HTTPS con el mismo nombre DNS y revisa los eventos de la Function y Nginx.')
  }
  if (result.status >= 300 && result.status < 400) {
    return failure('ORIGIN_REDIRECT', 'WEB-05 devolvió una redirección. Usa el nombre HTTPS final y configura la ruta de la API sin redirecciones; no se reenvió el token a otro destino.', result.status)
  }
  if (!result.ok) {
    const [code, message] = upstreamFailures[result.status] ?? ['ORIGIN_HTTP_ERROR', 'WEB-05 devolvió un error HTTP. Revisa los registros del proxy y de la API.']
    return failure(code, message, result.status, result.status === 429 ? 429 : 502)
  }
  if (!result.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return failure('ORIGIN_NOT_JSON', 'El origen respondió pero no devolvió JSON. Comprueba que el nombre DNS seleccione el vhost de la API, no una página web.', result.status)
  }
  let data
  try { data = await result.json() } catch {
    if (deadline.aborted) return failure('ORIGIN_DEADLINE', 'La respuesta de WEB-05 excedió 25 segundos antes de completar la descarga.', result.status, 504)
  }
  if (!Array.isArray(data?.sources)) {
    return failure('ORIGIN_INVALID_INVENTORY', 'WEB-05 devolvió JSON que no corresponde al inventario de seguridad.', result.status)
  }
  if (url.searchParams.get('diagnostico') === '1') {
    return json(200, { code: 'ORIGIN_OK', upstreamStatus: result.status, elapsedMs: Date.now() - startedAt })
  }
  return json(200, data)
}
