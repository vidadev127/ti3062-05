import { execFile } from 'node:child_process'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { connect, isIP } from 'node:net'
import { resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const PATH = '/internal/infra-status'
const PAGES_ORIGIN = 'https://ti3062-05.pages.dev'
const root = '/opt/ti3062-security'
const now = () => new Date().toISOString()
const digest = value => createHash('sha256').update(value).digest()
const isTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
const send = (res, status, body) => res.writeHead(status, {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
}).end(JSON.stringify(body))

function authorizedBrowser(authorization, secret) {
  const match = /^Bearer (v1\.(\d{10})\.[0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(authorization ?? '')
  if (!match) return false
  const [, scope, expiry, signature] = match
  const secondsLeft = Number(expiry) - Math.floor(Date.now() / 1000)
  if (secondsLeft <= 0 || secondsLeft > 90) return false
  const expected = createHmac('sha256', secret).update(`ti3062-inventory:GET:${PATH}\n${PAGES_ORIGIN}\n${scope}`).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

export function sourceResult(source, snapshot, requestedAt, error) {
  const sourceMatches = snapshot?.source === source && Array.isArray(snapshot.sections)
  const fresh = !error && sourceMatches && isTime(snapshot.startedAt) && isTime(snapshot.finishedAt) &&
    Date.parse(snapshot.startedAt) > Date.parse(requestedAt) && Date.parse(snapshot.finishedAt) >= Date.parse(snapshot.startedAt)
  const dates = sourceMatches ? snapshot.sections.map(section => section.lastValidAt).filter(isTime).sort() : []
  const errorMessage = fresh ? null : (error || 'No llegó un snapshot iniciado después de esta solicitud.')
  return {
    source, freshAfter: requestedAt, startedAt: fresh ? snapshot.startedAt : null, finishedAt: fresh ? snapshot.finishedAt : null,
    host: fresh ? snapshot.host : null,
    state: fresh ? (snapshot.sections.some(section => section.error) ? 'partial' : 'current') : 'unavailable',
    lastValidAt: dates.at(-1) ?? null,
    error: errorMessage,
    sections: sourceMatches ? snapshot.sections.map(section => ({
      id: section.id, title: section.title, columns: section.columns,
      rows: fresh && !section.error ? section.rows : [],
      lastValidAt: isTime(section.lastValidAt) ? section.lastValidAt : null,
      error: errorMessage || section.error,
    })) : [],
  }
}

async function waitForCurrent(source, read, requestedAt) {
  const deadline = performance.now() + 17000
  let last, readFailed = false, cutoff
  while (performance.now() < deadline) {
    try {
      const { snapshot, remoteNow } = await read()
      cutoff ??= remoteNow ?? requestedAt
      if (snapshot?.source === source) last = snapshot
      readFailed = false
      const result = sourceResult(source, last, cutoff)
      if (result.state !== 'unavailable') return result
    } catch {
      readFailed = true
    }
    await setTimeout(650)
  }
  return sourceResult(source, last, cutoff ?? requestedAt,
    readFailed ? 'No se pudo leer el canal de snapshots. Comprueba el recolector y el transporte.' : undefined)
}

export function createInventoryServer({ token, readWeb, readBd, readAws, readDepartments }) {
  if (!/^[a-f0-9]{64}$/i.test(token ?? '')) throw new Error('Falta HSL_ORIGIN_TOKEN (64 caracteres hexadecimales).')
  const expected = digest(token)
  let busy = false
  return createServer(async (req, res) => {
    if (req.url !== PATH) return send(res, 404, { error: 'Ruta no encontrada.' })
    const origin = req.headers.origin
    res.setHeader('Vary', 'Origin')
    if (origin !== undefined && origin !== PAGES_ORIGIN) return send(res, 403, { error: 'Origen no permitido.' })
    const browser = origin === PAGES_ORIGIN
    if (browser) res.setHeader('Access-Control-Allow-Origin', PAGES_ORIGIN)
    if (req.method === 'OPTIONS') {
      if (!browser || req.headers['access-control-request-method'] !== 'GET' ||
          req.headers['access-control-request-headers']?.trim().toLowerCase() !== 'authorization') {
        return send(res, 403, { error: 'Preflight no autorizado.' })
      }
      return res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Authorization',
        'Vary': 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers', 'Cache-Control': 'no-store',
      }).end()
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido.' })
    const permitted = browser ? authorizedBrowser(req.headers.authorization, token) :
      timingSafeEqual(expected, digest(req.headers['x-infra-token'] ?? ''))
    if (!permitted) return send(res, 401, { error: browser ? 'Permiso firmado ausente, inválido o vencido. Comprueba que Pages y WEB-05 usan el mismo secreto y que sus relojes están sincronizados.' : 'No autorizado.' })
    if (busy) return send(res, 429, { error: 'Ya hay una consulta en curso. Vuelve a generar el PDF.' })
    busy = true
    const requestedAt = now()
    try {
      const [sources, departments] = await Promise.all([
        Promise.all([waitForCurrent('WEB-05', readWeb, requestedAt), waitForCurrent('BD-05', readBd, requestedAt), readAws(requestedAt)]),
        readDepartments().catch(() => ({ error: 'No se pudo consultar el catálogo de HydroSense en MySQL.' })),
      ])
      send(res, 200, { requestedAt, completedAt: now(), sources, departments })
    } catch {
      send(res, 503, { error: 'No se pudo completar la consulta de infraestructura.' })
    } finally {
      busy = false
    }
  })
}

async function jsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function main(env) {
  if (process.getuid?.() === 0) throw new Error('La API debe ejecutarse como ti3062-report, no como root.')
  const mysql = await import('mysql2/promise')
  if (!env.HSL_DB_HOST || isIP(env.HSL_DB_HOST) || !env.HSL_DB_CA_FILE || !/^[a-f0-9]{64}$/i.test(env.HSL_DB_PASSWORD ?? '')) {
    throw new Error('Configura HSL_DB_HOST como DNS del certificado, HSL_DB_CA_FILE y HSL_DB_PASSWORD en el servicio.')
  }
  const pool = mysql.createPool({
    host: env.HSL_DB_HOST, user: 'ti3062_report', password: env.HSL_DB_PASSWORD,
    // Mantiene el destino privado existente; HSL_DB_HOST es el nombre que se verifica en TLS.
    stream: () => connect({ host: '10.5.2.90', port: 3306 }),
    database: 'ti3062_security', connectionLimit: 2, connectTimeout: 2000,
    ssl: { ca: await readFile(env.HSL_DB_CA_FILE), rejectUnauthorized: true, verifyIdentity: true },
  })
  const awsPath = '/var/lib/ti3062-security-api/aws.json'
  const server = createInventoryServer({
    token: env.HSL_ORIGIN_TOKEN,
    async readWeb() { return { snapshot: await jsonFile('/var/lib/ti3062-security-collect/current.json') } },
    async readBd() {
      const [[row]] = await pool.query({
        sql: "SELECT payload, TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', UTC_TIMESTAMP(3)) DIV 1000 AS clockMs FROM snapshot WHERE id=1",
        timeout: 2200,
      })
      if (!row || !Number.isSafeInteger(Number(row.clockMs))) throw new Error('Falta el reloj de BD-05.')
      // La comparación de frescura usa el mismo reloj que el recolector de BD-05.
      return { snapshot: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
        remoteNow: new Date(Number(row.clockMs)).toISOString() }
    },
    async readDepartments() {
      const [rows] = await pool.query({ sql: 'SELECT code, name FROM ti3062_05.departments ORDER BY code', timeout: 2200 })
      return { rows, capturedAt: now() }
    },
    async readAws(requestedAt) {
      try {
        // No pasar al proceso auxiliar los secretos que solo usa la API.
        const awsEnv = Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith('HSL_AWS_') ||
          ['HSL_WEB_INSTANCE_ID', 'HSL_BD_INSTANCE_ID', 'HOME', 'PATH', 'AWS_EC2_METADATA_DISABLED'].includes(key)))
        await promisify(execFile)('/usr/bin/python3', [root + '/collect.py', 'aws', awsPath], { env: awsEnv, timeout: 16500 })
        return sourceResult('AWS EC2', await jsonFile(awsPath), requestedAt)
      } catch {
        const last = await jsonFile(awsPath).catch(() => null)
        return sourceResult('AWS EC2', last, requestedAt, 'Falló el recolector AWS. Comprueba AWS CLI, IAM y la conectividad.')
      }
    },
  })
  server.listen(3040, '127.0.0.1')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.env).catch(error => { console.error(error.message); process.exitCode = 1 })
}
