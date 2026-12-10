import assert from 'node:assert/strict'
import test from 'node:test'
import { readDepartments } from './readDepartments.js'

test('responde después de navegar dentro de Pages y devuelve errores explícitos', async () => {
  const dashboard = 'https://32.193.192.115/'
  const pages = 'https://ti3062-05.pages.dev'
  const snapshot = { departments: [], capturedAt: '2026-12-10T15:00:00.000Z' }
  const previousChrome = globalThis.chrome
  let listener, dashboardUrl = dashboard
  const closed = []
  globalThis.chrome = {
    runtime: { onMessage: { addListener(handler) { listener = handler } } },
    tabs: {
      async create(options) {
        assert.deepEqual(options, { windowId: 3, url: dashboard, active: false })
        return { id: 4 }
      },
      async get() { return { status: 'complete', url: dashboardUrl } },
      async remove(id) { closed.push(id) },
    },
    scripting: { async executeScript({ target, func }) {
      assert.deepEqual(target, { tabId: 4 })
      assert.equal(func, readDepartments)
      return [{ result: snapshot }]
    } },
  }
  try {
    await import('./worker.js')
    const sender = { frameId: 0, url: pages + '/', tab: { windowId: 3 } }
    const message = { type: 'read-hydrosense-departments' }
    const request = () => new Promise(resolve => {
      assert.equal(listener(message, sender, resolve), true)
    })
    assert.deepEqual(await request(), { snapshot })
    dashboardUrl = dashboard + 'login'
    assert.match((await request()).error, /Inicia sesión/)
    assert.deepEqual(closed, [4, 4])
    const denied = await new Promise(resolve => listener(message, { ...sender, origin: 'https://example.com' }, resolve))
    assert.match(denied.error, /solo está disponible/)
    assert.deepEqual(closed, [4, 4])
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome
    else globalThis.chrome = previousChrome
  }
})
