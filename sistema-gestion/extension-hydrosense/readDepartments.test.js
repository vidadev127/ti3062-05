import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { readDepartments } from './readDepartments.js'

function extract(options, { signedIn = true, pathname = '/' } = {}) {
  return runInNewContext(`(${readDepartments.toString()})()`, {
    location: { origin: 'https://32.193.192.115', pathname, search: '' },
    document: { querySelector(selector) {
      if (selector === 'form[action="/logout"]') return signedIn ? {} : null
      if (selector === 'form.filters[action="/"] select[name="department"]') return { options }
      return null
    } },
  })
}

test('lee todos los departamentos del filtro, sin copiar ids internos ni la sesión', () => {
  const snapshot = extract([
    { value: '', textContent: 'Todos' },
    { value: '42', textContent: 'TEST-1 · Nombre · compuesto' },
    { value: '43', textContent: 'TEST-2 · Sin lecturas' },
  ])
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.departments)), [
    { code: 'TEST-1', name: 'Nombre · compuesto' }, { code: 'TEST-2', name: 'Sin lecturas' },
  ])
  assert.ok(Number.isFinite(Date.parse(snapshot.capturedAt)))
})

test('distingue un catálogo vacío autorizado de una sesión vencida o una vista inválida', () => {
  const empty = [{ value: '', textContent: 'Todos' }]
  assert.equal(extract(empty).departments.length, 0)
  assert.throws(() => extract(empty, { signedIn: false, pathname: '/login' }), /Inicia sesión/)
  assert.throws(() => extract([]), /No se encontró el catálogo/)
})
