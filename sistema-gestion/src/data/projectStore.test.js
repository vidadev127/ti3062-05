import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'

globalThis.indexedDB = new IDBFactory()

const { loadProject, replaceProject, saveCloudDraft, saveNistDraft, savePlanningDraft, saveProblemDraft, saveProject } = await import('./projectStore.js')
const { createEmptyProject, createRecord } = await import('./projectModel.js')
const { upsertCloudAlternative } = await import('./cloudModel.js')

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

test('persiste cada actualización de planificación y conserva las otras secciones', async () => {
  const initial = await loadProject()
  initial.problem.context = 'Contexto existente'
  initial.cloud.alternatives.push(createRecord({ providerName: 'AWS' }))
  await saveProject(initial)
  const milestone = createRecord({ name: 'Entrega', description: 'Primera entrega', startDate: '2026-05-01', endDate: '2026-05-30' })
  const responsible = createRecord({ name: 'Alex', role: 'administración' })
  const task = createRecord({ code: 'T-01', description: 'Planificar', milestoneId: milestone.id, responsibleId: responsible.id, role: 'administración', status: 'pendiente', startDate: '2026-05-02', endDate: '2026-05-10', dependencyIds: [] })
  await savePlanningDraft({ milestones: [milestone], teamMembers: [responsible], tasks: [task] })
  const loaded = await loadProject()
  assert.equal(loaded.tasks[0].id, task.id)
  assert.equal(loaded.teamMembers[0].role, 'administración')
  assert.equal(loaded.problem.context, 'Contexto existente')
  assert.equal(loaded.cloud.alternatives[0].providerName, 'AWS')
})

test('rechaza guardar planificación con fechas invertidas', async () => {
  const milestone = createRecord({ name: 'Hito', startDate: '2026-05-20', endDate: '2026-05-01' })
  await assert.rejects(savePlanningDraft({ milestones: [milestone], teamMembers: [], tasks: [] }), /término/)
})

test('persiste controles NIST y relaciones con requerimientos en IndexedDB', async () => {
  const project = await loadProject()
  const functional = createRecord({ code: 'RF-01', title: 'Registro seguro' })
  const nonFunctional = createRecord({ code: 'RNF-01', title: 'Trazabilidad' })
  project.problem.functionalRequirements.push(functional)
  project.problem.nonFunctionalRequirements.push(nonFunctional)
  await saveProject(project)
  const control = createRecord({ code: 'AC-2', name: 'Gestión de cuentas', description: 'Control de cuentas', status: 'pendiente', technologyLayer: 'aplicación', functionalRequirementIds: [functional.id], nonFunctionalRequirementIds: [nonFunctional.id] })
  await saveNistDraft([control])
  const loaded = await loadProject()
  assert.equal(loaded.nistControls[0].code, 'AC-2')
  assert.deepEqual(loaded.nistControls[0].functionalRequirementIds, [functional.id])
  assert.deepEqual(loaded.nistControls[0].nonFunctionalRequirementIds, [nonFunctional.id])
  assert.equal(loaded.problem.functionalRequirements[0].id, functional.id)
})

test('rechaza controles NIST con requerimientos inexistentes', async () => {
  await loadProject()
  const control = createRecord({ code: 'AC-2', name: 'Gestión de cuentas', status: 'pendiente', technologyLayer: 'red', functionalRequirementIds: ['missing'] })
  await assert.rejects(saveNistDraft([control]), /requerimiento funcional inexistente/)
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

test('guarda cloud desde IndexedDB y conserva problemática, teamMembers y el resto del proyecto', async () => {
  const current = await loadProject()
  const functionalRequirement = createRecord({ code: 'RF-01', title: 'Requerimiento funcional persistido' })
  const nonFunctionalRequirement = createRecord({ code: 'RNF-01', title: 'Requerimiento no funcional persistido' })
  current.teamMembers.push(createRecord({ name: 'Integrante que debe conservarse' }))
  current.problem.context = 'Contexto existente que no debe sobrescribirse'
  current.problem.functionalRequirements.push(functionalRequirement)
  current.problem.nonFunctionalRequirements.push(nonFunctionalRequirement)
  current.problem.actors.push(createRecord({ title: 'Actor existente' }))
  current.tasks.push(createRecord({ title: 'Tarea existente', status: 'pendiente' }))
  await saveProject(current)

  const before = await loadProject()
  const alternative = createRecord({
    providerName: 'Proveedor capturado por el usuario',
    serviceType: 'IaaS',
    monthlyCost: '',
    currency: '',
  })
  const cloudDraft = {
    alternatives: [alternative],
    comparisons: [],
    decision: {
      selectedAlternativeId: alternative.id,
      justification: 'Justificación ingresada',
      functionalRequirementIds: [functionalRequirement.id],
      nonFunctionalRequirementIds: [nonFunctionalRequirement.id],
    },
  }
  const saved = await saveCloudDraft(cloudDraft)
  const reloaded = await loadProject()

  assert.deepEqual(reloaded.cloud, cloudDraft)
  assert.deepEqual(reloaded.problem, before.problem)
  assert.deepEqual(reloaded.teamMembers, before.teamMembers)
  assert.deepEqual(reloaded.tasks, before.tasks)
  assert.deepEqual(reloaded, saved)
})

test('registra dos proveedores consecutivamente y mantiene ambos tras recargar IndexedDB', async () => {
  const project = await loadProject()
  project.problem.context = 'Problemática que debe permanecer intacta'
  project.problem.functionalRequirements.push(createRecord({ code: 'RF-01', title: 'RF existente' }))
  project.problem.nonFunctionalRequirements.push(createRecord({ code: 'RNF-01', title: 'RNF existente' }))
  await saveProject(project)
  const problemBefore = (await loadProject()).problem

  const aws = createRecord({ providerName: 'AWS', serviceType: 'IaaS', monthlyCost: '', currency: '' })
  let latest = await loadProject()
  await saveCloudDraft(upsertCloudAlternative(latest.cloud, aws))
  latest = await loadProject()
  assert.deepEqual(latest.cloud.alternatives.map((item) => item.providerName), ['AWS'])

  const googleCloud = createRecord({ providerName: 'Google Cloud', serviceType: 'PaaS', monthlyCost: '', currency: '' })
  await saveCloudDraft(upsertCloudAlternative(latest.cloud, googleCloud))
  const afterReload = await loadProject()

  assert.deepEqual(afterReload.cloud.alternatives.map((item) => item.providerName), ['AWS', 'Google Cloud'])
  assert.deepEqual(afterReload.problem, problemBefore)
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
