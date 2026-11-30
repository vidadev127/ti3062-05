import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'

globalThis.indexedDB = new IDBFactory()

const { loadProject, replaceProject, saveProject } = await import('./projectStore.js')
const { createEmptyProject, createRecord } = await import('./projectModel.js')

async function clearDatabase() {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('ti3062-05-project')
    request.onsuccess = resolve
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('La base de datos quedó bloqueada durante la prueba.'))
  })
}

beforeEach(clearDatabase)

test('inicializa y mantiene datos entre lecturas de IndexedDB', async () => {
  const initial = await loadProject()
  assert.equal(initial.project.code, 'TI3062-05')
  initial.tasks.push(createRecord({ title: 'Tarea persistida', status: 'pendiente' }))
  await saveProject(initial)
  const afterReload = await loadProject()
  assert.equal(afterReload.tasks[0].title, 'Tarea persistida')
})

test('reemplaza el proyecto completo solo cuando el documento es válido', async () => {
  const original = await loadProject()
  original.problem.context = 'Contexto anterior'
  await saveProject(original)

  const replacement = createEmptyProject()
  replacement.problem.context = 'Proyecto importado'
  replacement.evidence = [createRecord({ name: 'adjunto', data: 'data:text/plain;base64,YQ==' })]
  await replaceProject(replacement)
  const restored = await loadProject()
  assert.equal(restored.problem.context, 'Proyecto importado')
  assert.equal(restored.evidence[0].data, 'data:text/plain;base64,YQ==')
  assert.equal(restored.tasks.length, 0)

  await assert.rejects(replaceProject({ ...replacement, schemaVersion: 44 }), /Versión no compatible/)
  assert.equal((await loadProject()).problem.context, 'Proyecto importado')
})
