import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHmac } from 'node:crypto'
import { createInventoryServer, sourceResult } from '../../../infraestructura/seguridad/api.mjs'
import { onRequest } from '../../functions/api/seguridad.js'
import { loadSecurityInventory } from './securityInventory.js'

const time = '2026-12-10T20:00:00.000Z'
const token = 'a'.repeat(64)
const secret = 'b'.repeat(64)
const pages = 'https://ti3062-05.pages.dev'
const env = { INFRA_VIEW_SECRET: secret, INFRA_ORIGIN_TOKEN: token }
const auth = 'Basic ' + btoa('informe:' + secret)
const issue = (origin = pages, authorization = auth) => onRequest({ request: new Request(pages + '/api/seguridad', {
  method: 'POST', headers: { Origin: origin, Authorization: authorization },
}), env })
const makeSnapshot = (source, startedAt) => ({ source, startedAt, finishedAt: startedAt, sections: [
  { id: 'users', title: 'Usuarios', columns: ['Usuario'], rows: [['fixture']], error: null, lastValidAt: startedAt },
] })

test('la API no devuelve filas tomadas antes del inicio ni filas de controles fallidos', () => {
  const old = makeSnapshot('WEB-05', '2026-12-10T19:59:59.900Z')
  const stale = sourceResult('WEB-05', old, time)
  assert.equal(stale.state, 'unavailable')
  assert.equal(stale.sections[0].lastValidAt, old.finishedAt)
  assert.deepEqual(stale.sections[0].rows, [])
  const equal = makeSnapshot('WEB-05', time)
  assert.equal(sourceResult('WEB-05', equal, time).state, 'unavailable')
  const fresh = makeSnapshot('WEB-05', '2026-12-10T20:00:00.001Z')
  fresh.sections.push({ ...fresh.sections[0], id: 'ufw', error: 'Falló UFW' })
  const partial = sourceResult('WEB-05', fresh, time)
  assert.equal(partial.state, 'partial')
  assert.deepEqual(partial.sections[0].rows, [['fixture']])
  assert.deepEqual(partial.sections[1].rows, [])
})

test('servidor local: solo GET autorizado y una consulta nueva por cada solicitud', async t => {
  const times = []
  let bdReads = 0
  let bdClock = 0
  const clock = time => new Date(time).toISOString()
  const current = source => makeSnapshot(source, clock(Date.now() + 20))
  const server = createInventoryServer({ token, readWeb: async () => ({ snapshot: current('WEB-05') }),
    async readBd() {
      if (bdReads++ % 2 === 0) {
        bdClock = Date.now() + 60000 // El reloj de BD-05 va adelantado respecto de WEB-05.
        const previous = makeSnapshot('BD-05', clock(bdClock - 1000))
        previous.sections[0].rows = [['no-publicar-anterior']]
        return { snapshot: previous, remoteNow: clock(bdClock) }
      }
      return { snapshot: makeSnapshot('BD-05', clock(bdClock + 500)), remoteNow: clock(bdClock + 600) }
    },
    readAws: async requestedAt => { times.push(requestedAt); return sourceResult('AWS EC2', current('AWS EC2'), requestedAt) },
    readDepartments: async () => ({ rows: [] }),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}/internal/infra-status`
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { headers: { 'X-Infra-Token': secret } })).status, 401)
  assert.equal((await fetch(url, { method: 'POST', headers: { 'X-Infra-Token': token } })).status, 405)
  for (let i = 0; i < 2; i++) {
    const response = await fetch(url, { headers: { 'X-Infra-Token': token } })
    assert.equal(response.headers.get('Cache-Control'), 'no-store, private')
    const data = await response.json()
    assert.ok(data.sources.every(source => source.state === 'current'))
    assert.ok(data.sources.every(source => Date.parse(source.startedAt) > Date.parse(source.freshAfter)))
    assert.deepEqual(data.sources[1].sections[0].rows, [['fixture']])
  }
  assert.equal(times.length, 2)
  assert.equal(bdReads, 4)
})

test('Pages autentica y firma un permiso temporal sin conectarse al origen', async t => {
  const login = pages + '/api/seguridad?login=1'
  assert.equal((await onRequest({ request: new Request(login), env })).status, 401)
  assert.equal((await onRequest({ request: new Request(login, { headers: { Authorization: auth } }), env })).status, 200)
  assert.equal((await onRequest({ request: new Request(login.replace('https:', 'http:'), { headers: { Authorization: auth } }), env })).status, 403)
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Pages no debe consultar WEB-05.') })
  assert.equal((await issue('https://outside.example')).status, 403)
  assert.equal((await issue(pages, '')).status, 401)
  assert.equal((await issue(pages, 'Basic ' + btoa('informe:' + token))).status, 401)
  const response = await issue()
  assert.equal(response.headers.get('Cache-Control'), 'no-store, private')
  const result = await response.json()
  assert.deepEqual(Object.keys(result), ['permit'])
  assert.match(result.permit, /^v1\.\d{10}\.[0-9a-f-]{36}\.[0-9a-f]{64}$/)
  const [, expiry] = result.permit.split('.')
  const secondsLeft = Number(expiry) - Math.floor(Date.now() / 1000)
  assert.ok(secondsLeft > 0 && secondsLeft <= 60)
  assert.equal(fetch.mock.callCount(), 0)
})

test('la API acepta CORS y permisos de Pages, no el secreto de origen desde el navegador', async t => {
  let collected = 0
  const current = source => makeSnapshot(source, new Date(Date.now() + 20).toISOString())
  const server = createInventoryServer({ token, readWeb: async () => ({ snapshot: current('WEB-05') }),
    readBd: async () => ({ snapshot: current('BD-05') }),
    readAws: async requestedAt => { collected++; return sourceResult('AWS EC2', current('AWS EC2'), requestedAt) },
    readDepartments: async () => ({ rows: [] }),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}/internal/infra-status`
  const preflight = { Origin: pages, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' }
  const allowed = await fetch(url, { method: 'OPTIONS', headers: preflight })
  assert.equal(allowed.status, 204)
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), pages)
  assert.equal(allowed.headers.get('Access-Control-Allow-Headers'), 'Authorization')
  assert.equal(allowed.headers.get('Access-Control-Allow-Credentials'), null)
  for (const headers of [{ ...preflight, Origin: 'https://outside.example' }, { ...preflight, 'Access-Control-Request-Headers': 'x-infra-token' }]) {
    assert.equal((await fetch(url, { method: 'OPTIONS', headers })).status, 403)
  }
  const { permit } = await (await issue()).json()
  const request = (Authorization, Origin = pages) => fetch(url, { headers: { Authorization, Origin } })
  const disallowed = await request(`Bearer ${permit}`, 'https://outside.example')
  assert.equal(disallowed.status, 403)
  assert.equal(disallowed.headers.get('Access-Control-Allow-Origin'), null)
  assert.equal((await fetch(url, { headers: { Origin: pages, 'X-Infra-Token': token } })).status, 401)
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${permit}` } })).status, 401)
  const expired = `v1.${Math.floor(Date.now() / 1000) - 1}.${crypto.randomUUID()}`
  const signature = createHmac('sha256', token).update(`ti3062-inventory:GET:/internal/infra-status\n${pages}\n${expired}`).digest('hex')
  assert.equal((await request(`Bearer ${expired}.${signature}`)).status, 401)
  assert.equal((await request(`Bearer ${permit.slice(0, -1)}${permit.endsWith('0') ? '1' : '0'}`)).status, 401)
  assert.equal(collected, 0)
  const inventory = await request(`Bearer ${permit}`)
  assert.equal(inventory.status, 200)
  assert.equal(inventory.headers.get('Access-Control-Allow-Origin'), pages)
  assert.equal(inventory.headers.get('Cache-Control'), 'no-store, private')
  assert.equal((await inventory.json()).sources.length, 3)
  assert.equal(collected, 1)
})

test('el navegador pide un permiso y luego consulta directamente WEB-05, sin cookies ni persistencia del permiso', async t => {
  const calls = []
  const settings = {}
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => settings[key] ?? null,
    setItem: (key, value) => { settings[key] = value },
  } })
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage)
    else delete globalThis.sessionStorage
  })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options])
    return url === '/api/seguridad' ? Response.json({ permit: 'temporary-not-to-store' }) : Response.json({
      requestedAt: time,
      sources: ['WEB-05', 'BD-05', 'AWS EC2'].map(source => ({ source, sections: [], lastValidAt: time })),
    })
  })
  assert.equal((await loadSecurityInventory()).sources.length, 3)
  assert.deepEqual(calls.map(([url, options]) => [url, options.method ?? 'GET', options.credentials]), [
    ['/api/seguridad', 'POST', 'same-origin'], ['https://32.193.192.115/internal/infra-status', 'GET', 'omit'],
  ])
  assert.equal(calls[1][1].headers.Authorization, 'Bearer temporary-not-to-store')
  assert.equal(calls[1][1].redirect, 'error')
  assert.doesNotMatch(JSON.stringify(settings), /temporary-not-to-store/)
})
