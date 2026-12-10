import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createInventoryServer, sourceResult } from '../../../infraestructura/seguridad/api.mjs'
import { onRequest } from '../../functions/api/seguridad.js'

const time = '2026-12-10T20:00:00.000Z'
const token = 'a'.repeat(64)
const secret = 'b'.repeat(64)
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

test('Pages bloquea sin autenticación y separa las credenciales del navegador y del origen', async () => {
  const env = { INFRA_VIEW_SECRET: secret, INFRA_ORIGIN_TOKEN: token, INFRA_ORIGIN: 'https://origin.example' }
  const login = 'https://test.pages.dev/api/seguridad?login=1'
  const auth = 'Basic ' + btoa('informe:' + secret)
  assert.equal((await onRequest({ request: new Request(login), env })).status, 401)
  assert.equal((await onRequest({ request: new Request(login, { headers: { Authorization: auth } }), env })).status, 200)
  assert.equal((await onRequest({ request: new Request(login.replace('https:', 'http:'), { headers: { Authorization: auth } }), env })).status, 403)
  const originalFetch = globalThis.fetch
  const upstream = { requestedAt: time, sources: [] }
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://origin.example/internal/infra-status')
    assert.equal(options.headers['X-Infra-Token'], token)
    assert.equal(options.headers.Authorization, undefined)
    assert.equal(options.redirect, 'manual')
    assert.equal(options.cf.cacheTtl, 0)
    return Response.json(upstream)
  }
  try {
    const url = 'https://test.pages.dev/api/seguridad'
    assert.equal((await onRequest({ request: new Request(url), env })).status, 401)
    const originAsBasic = 'Basic ' + btoa('informe:' + token)
    assert.equal((await onRequest({ request: new Request(url, { headers: { Authorization: originAsBasic } }), env })).status, 401)
    assert.equal((await onRequest({ request: new Request(url, { headers: { Authorization: auth } }),
      env: { ...env, INFRA_ORIGIN_TOKEN: secret } })).status, 503)
    const result = await onRequest({ request: new Request(url, { headers: { Authorization: auth, 'Sec-Fetch-Site': 'same-origin' } }), env })
    assert.deepEqual(await result.json(), upstream)
    const diagUrl = url + '?diagnostico=1'
    assert.equal((await onRequest({ request: new Request(diagUrl), env })).status, 401)
    const diag = await (await onRequest({ request: new Request(diagUrl, { headers: { Authorization: auth } }), env })).json()
    assert.equal(diag.code, 'ORIGIN_OK')
    assert.equal(diag.upstreamStatus, 200)
    assert.equal(diag.sources, undefined)
    assert.equal((await onRequest({ request: new Request(url, { headers: { Authorization: auth, 'Sec-Fetch-Site': 'cross-site' } }), env })).status, 403)
  } finally { globalThis.fetch = originalFetch }
})

test('Pages detecta los orígenes IP y diferencia redirección, rechazo, TLS y error de transporte', async t => {
  const env = { INFRA_VIEW_SECRET: secret, INFRA_ORIGIN_TOKEN: token, INFRA_ORIGIN: 'https://origin.example' }
  const invoke = (bindings = env) => onRequest({ request: new Request('https://test.pages.dev/api/seguridad?diagnostico=1', {
    headers: { Authorization: 'Basic ' + btoa('informe:' + secret) },
  }), env: bindings })
  const marker = 'dato interno que no debe publicarse'
  let requestCount = 0
  let reply
  t.mock.method(globalThis, 'fetch', async () => {
    requestCount++
    if (reply instanceof Error) throw reply
    return reply
  })
  for (const INFRA_ORIGIN of ['https://192.0.2.42', 'https://0xc000022a', 'https://[2001:db8::7]']) {
    const response = await invoke({ ...env, INFRA_ORIGIN })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'ORIGIN_IP_LITERAL')
  }
  assert.equal(requestCount, 0)
  for (const [status, code] of [[302, 'ORIGIN_REDIRECT'], [401, 'ORIGIN_UNAUTHORIZED'], [404, 'ORIGIN_ROUTE_MISSING'],
    [525, 'ORIGIN_TLS_HANDSHAKE'], [526, 'ORIGIN_TLS_CERTIFICATE'], [200, 'ORIGIN_NOT_JSON']]) {
    reply = new Response(marker, { status, headers: { Location: 'https://redirect.example/' + marker } })
    const result = await invoke()
    const body = await result.text()
    assert.deepEqual([result.status, JSON.parse(body).code, JSON.parse(body).upstreamStatus], [502, code, status])
    assert.ok(!body.includes(marker) && !body.includes('redirect.example'))
  }
  assert.equal(requestCount, 6)
  reply = new TypeError(marker)
  const body = await (await invoke()).text()
  assert.equal(JSON.parse(body).code, 'ORIGIN_FETCH_FAILED')
  assert.ok(!body.includes(marker))
})
