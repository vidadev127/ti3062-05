import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'

globalThis.indexedDB = new IDBFactory()

const { loadProject, replaceProject, saveProblemDraft, saveProject } = await import('./projectStore.js')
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

test('guarda la problemática dentro del modelo completo y conserva las demás secciones', async () => {
  const current = await loadProject()
  current.teamMembers.push(createRecord({ name: 'Integrante conservado' }))
  current.roles.push(createRecord({ name: 'Rol conservado' }))
  current.milestones.push(createRecord({ title: 'Hito conservado' }))
  current.tasks.push(createRecord({ title: 'Tarea conservada', status: 'pendiente' }))
  current.cloud.alternatives.push(createRecord({ name: 'Alternativa conservada' }))
  current.nistControls.push(createRecord({ code: 'AC-1' }))
  current.implementationLog.push(createRecord({ note: 'Bitácora conservada' }))
  current.evidence.push(createRecord({ name: 'Evidencia conservada' }))
  current.technicalTests.push(createRecord({ name: 'Prueba conservada' }))
  current.findings.push(createRecord({ name: 'Hallazgo conservado' }))
  current.ciaAnalysis.push(createRecord({ name: 'Análisis conservado' }))
  current.residualRisks.push(createRecord({ name: 'Riesgo conservado' }))
  current.itGovernance.assessments.push(createRecord({ name: 'Evaluación conservada' }))
  current.improvementActions.push(createRecord({ name: 'Acción conservada' }))
  await saveProject(current)

  const currentFromStorage = await loadProject()
  const incompleteState = { ...currentFromStorage }
  delete incompleteState.teamMembers
  await assert.rejects(saveProject(incompleteState), /teamMembers.*lista/)
  const problemDraft = { ...currentFromStorage.problem, context: 'Contexto ingresado en el formulario' }
  const savedProblem = await saveProblemDraft(problemDraft)

  const saved = await loadProject()
  assert.equal(saved.problem.context, 'Contexto ingresado en el formulario')
  for (const section of ['milestones', 'teamMembers', 'roles', 'tasks', 'cloud', 'nistControls', 'implementationLog', 'evidence', 'technicalTests', 'findings', 'ciaAnalysis', 'residualRisks', 'itGovernance', 'improvementActions']) {
    assert.deepEqual(saved[section], currentFromStorage[section], `${section} debe preservarse al guardar problemática`)
  }
  assert.deepEqual(saved, savedProblem)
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
