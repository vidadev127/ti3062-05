const endpoint = '/api/seguridad'
export const securityLoginUrl = endpoint + '?login=1'
const key = 'ti3062-security-last-valid'
const sources = ['WEB-05', 'BD-05', 'AWS EC2']
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

export async function loadSecurityInventory() {
  let last = {}
  try { last = JSON.parse(sessionStorage.getItem(key)) || {} } catch { /* Puede estar deshabilitado. */ }
  const requestedAt = new Date().toISOString()
  try {
    const response = await fetch(endpoint, {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(28000),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const upstream = Number.isInteger(data?.upstreamStatus) ? `; origen HTTP ${data.upstreamStatus}` : ''
      const detail = data?.code ? ` [${data.code}${upstream}]` : ''
      throw new Error((data?.error || `La consulta falló (HTTP ${response.status}).`) + detail)
    }
    if (!timestamp(data?.requestedAt) || data.sources?.length !== sources.length ||
        !sources.every(name => data.sources.some(source => source.source === name && Array.isArray(source.sections)))) {
      throw new Error('La API no devolvió un inventario válido. Verifica que las Pages Functions estén desplegadas.')
    }
    for (const source of data.sources) {
      if (timestamp(source.lastValidAt)) last[source.source] = source.lastValidAt
      else if (timestamp(last[source.source])) source.lastValidAt = last[source.source]
    }
    try { sessionStorage.setItem(key, JSON.stringify(last)) } catch { /* Solo se guardan fechas, nunca inventarios. */ }
    return data
  } catch (error) {
    const message = error.name === 'TimeoutError' ? 'La consulta de seguridad excedió el tiempo de espera.' :
      error.name === 'TypeError' ? 'No se pudo conectar a la API de seguridad.' : error.message
    return { requestedAt, error: message, sources: sources.map(source => ({
      source, state: 'unavailable', lastValidAt: timestamp(last[source]) ? last[source] : null, sections: [],
    })) }
  }
}
