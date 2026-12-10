const endpoint = '/api/seguridad'
const inventoryUrl = 'https://32.193.192.115/internal/infra-status'
export const securityLoginUrl = endpoint + '?login=1'
const key = 'ti3062-security-last-valid'
const sources = ['WEB-05', 'BD-05', 'AWS EC2']
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

async function readResponse(response, label) {
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`${label}: ${data?.error || `HTTP ${response.status}.`}`)
  }
  return data
}

export async function loadSecurityInventory() {
  let last = {}
  try { last = JSON.parse(sessionStorage.getItem(key)) || {} } catch { /* Puede estar deshabilitado. */ }
  const requestedAt = new Date().toISOString()
  let stage = 'Pages'
  try {
    const issuer = await fetch(endpoint, {
      method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
    })
    const authorization = await readResponse(issuer, stage)
    if (typeof authorization?.permit !== 'string' || !authorization.permit) throw new Error('Pages no emitió un permiso temporal válido.')
    stage = 'WEB-05'
    // Solo el permiso efímero llega a WEB-05; nunca se guarda ni se incluye en el PDF.
    const response = await fetch(inventoryUrl, {
      mode: 'cors', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/json', Authorization: `Bearer ${authorization.permit}` }, signal: AbortSignal.timeout(28000),
    })
    const data = await readResponse(response, stage)
    if (!timestamp(data?.requestedAt) || data.sources?.length !== sources.length ||
        !sources.every(name => data.sources.some(source => source.source === name && Array.isArray(source.sections)))) {
      throw new Error('WEB-05 no devolvió un inventario válido.')
    }
    for (const source of data.sources) {
      if (timestamp(source.lastValidAt)) last[source.source] = source.lastValidAt
      else if (timestamp(last[source.source])) source.lastValidAt = last[source.source]
    }
    try { sessionStorage.setItem(key, JSON.stringify(last)) } catch { /* Solo se guardan fechas, nunca inventarios. */ }
    return data
  } catch (error) {
    const message = error.name === 'TimeoutError' ? `${stage}: se agotó el tiempo de espera.` :
      error.name === 'TypeError' ? (stage === 'WEB-05'
        ? 'No se pudo leer WEB-05 desde el navegador. Comprueba el certificado HTTPS y el preflight OPTIONS de CORS.'
        : 'No se pudo solicitar el permiso temporal a Pages.') : error.message
    return { requestedAt, error: message, sources: sources.map(source => ({
      source, state: 'unavailable', lastValidAt: timestamp(last[source]) ? last[source] : null, sections: [],
    })) }
  }
}
