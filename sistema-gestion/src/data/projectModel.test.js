import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { calculateMilestoneProgress, createEmptyProject, createRecord, getDashboardMetrics, makeExportSnapshot, parseProjectJson, validateProject } from './projectModel.js'

test('el avance y los indicadores se derivan de los registros', () => {
  const project = createEmptyProject()
  project.tasks = [
    createRecord({ title: 'Pendiente', status: 'pendiente' }),
    createRecord({ title: 'En curso', status: 'en-progreso' }),
    createRecord({ title: 'Bloqueada', status: 'bloqueada' }),
    createRecord({ title: 'Terminada', status: 'completada' }),
  ]
  project.nistControls = [createRecord({ status: 'implementado' })]
  project.technicalTests = [createRecord({ status: 'aprobada' }), createRecord({ status: 'fallida' })]
  project.residualRisks = [createRecord({ title: 'Riesgo' })]

  assert.deepEqual(getDashboardMetrics(project), {
    progress: 25,
    taskCounts: { pendiente: 1, 'en progreso': 1, bloqueada: 1, completada: 1 },
    implementedControls: 1,
    passedTests: 1,
    failedTests: 1,
    residualRisks: 1,
    pendingTasks: [project.tasks[0]],
    milestoneProgress: [],
  })
})

test('un proyecto vacío presenta indicadores en cero', () => {
  const metrics = getDashboardMetrics(createEmptyProject())
  assert.equal(metrics.progress, 0)
  assert.deepEqual(metrics.taskCounts, { pendiente: 0, 'en progreso': 0, bloqueada: 0, completada: 0 })
  assert.equal(metrics.implementedControls, 0)
  assert.equal(metrics.passedTests, 0)
  assert.equal(metrics.failedTests, 0)
  assert.equal(metrics.residualRisks, 0)
  assert.deepEqual(metrics.pendingTasks, [])
  assert.deepEqual(metrics.milestoneProgress, [])
})

test('valida relaciones, fechas, estados y dependencias circulares de planificación', () => {
  const project = createEmptyProject()
  const milestone = createRecord({ name: 'Entrega', startDate: '2026-05-01', endDate: '2026-05-31' })
  const person = createRecord({ name: 'Responsable', role: 'desarrollo' })
  const first = createRecord({ description: 'Diseñar', milestoneId: milestone.id, responsibleId: person.id, role: 'desarrollo', status: 'pendiente', startDate: '2026-05-01', endDate: '2026-05-05', dependencyIds: [] })
  const second = createRecord({ description: 'Implementar', milestoneId: milestone.id, responsibleId: person.id, role: 'desarrollo', status: 'en progreso', startDate: '2026-05-06', endDate: '2026-05-20', dependencyIds: [first.id] })
  project.milestones = [milestone]; project.teamMembers = [person]; project.tasks = [first, second]
  assert.equal(validateProject(project), null)
  assert.match(validateProject({ ...project, tasks: [{ ...second, dependencyIds: [first.id] }, { ...first, dependencyIds: [second.id] }] }), /ciclos/)
  assert.match(validateProject({ ...project, tasks: [{ ...first, startDate: '2026-05-10', endDate: '2026-05-01' }, second] }), /término/)
  assert.match(validateProject({ ...project, tasks: [{ ...first, milestoneId: 'no-existe' }, second] }), /hito inexistente/)
})

test('calcula el avance de un hito a partir de sus tareas completadas', () => {
  const milestone = { id: 'h1', name: 'Entrega' }
  const tasks = [{ milestoneId: 'h1', status: 'completada' }, { milestoneId: 'h1', status: 'pendiente' }, { milestoneId: 'h2', status: 'completada' }]
  assert.deepEqual(calculateMilestoneProgress(milestone, tasks), { milestoneId: 'h1', name: 'Entrega', progress: 50, taskCount: 2, completedTasks: 1 })
})

test('valida controles NIST, estados, capas y relaciones con requerimientos', () => {
  const project = createEmptyProject()
  const functional = createRecord({ code: 'RF-01', title: 'Registro seguro' })
  const nonFunctional = createRecord({ code: 'RNF-01', title: 'Trazabilidad' })
  project.problem.functionalRequirements = [functional]
  project.problem.nonFunctionalRequirements = [nonFunctional]
  project.nistControls = [createRecord({ code: 'AC-2', name: 'Gestión de cuentas', status: 'implementado', technologyLayer: 'aplicación', functionalRequirementIds: [functional.id], nonFunctionalRequirementIds: [nonFunctional.id] })]
  assert.equal(validateProject(project), null)
  assert.equal(getDashboardMetrics({ ...project, nistControls: [...project.nistControls, createRecord({ status: 'verificado' })] }).implementedControls, 2)
  assert.match(validateProject({ ...project, nistControls: [{ ...project.nistControls[0], functionalRequirementIds: ['missing'] }] }), /requerimiento funcional inexistente/)
  assert.match(validateProject({ ...project, nistControls: [{ ...project.nistControls[0], status: 'invalid' }] }), /estado.*no es válido/)
})

test('exportación e importación JSON conservan todas las secciones y archivos adjuntos', async () => {
  const project = createEmptyProject()
  project.evidence = [createRecord({ name: 'evidencia.txt', mediaType: 'text/plain', data: new Blob(['test'], { type: 'text/plain' }) })]
  project.tasks = [createRecord({ title: 'Validar', status: 'pendiente', relationships: { evidenceIds: [project.evidence[0].id] } })]
  const snapshot = await makeExportSnapshot(project)
  const imported = parseProjectJson(JSON.stringify(snapshot))
  assert.equal(imported.evidence[0].data instanceof Blob, true)
  assert.equal(await imported.evidence[0].data.text(), 'test')
  assert.equal(imported.tasks[0].relationships.evidenceIds[0], imported.evidence[0].id)
})

test('rechaza JSON inválido, versiones incompatibles y estructuras incompletas', () => {
  assert.throws(() => parseProjectJson('{'), /JSON no es válido/)
  assert.throws(() => parseProjectJson('{"schemaVersion":99}'), /Versión no compatible/)
  assert.throws(() => parseProjectJson(JSON.stringify({ ...createEmptyProject(), tasks: {} })), /tasks.*lista/)
})

test('rechaza relaciones que apuntan a registros inexistentes', () => {
  const project = createEmptyProject()
  project.tasks = [createRecord({ title: 'Tarea', relationships: { evidenceIds: ['missing-evidence'] } })]
  assert.throws(() => parseProjectJson(JSON.stringify(project)), /identificador inexistente/)
})

test('un fixture vacío cumple el esquema y no contiene resultados', () => {
  const emptyFixture = createEmptyProject()
  const project = parseProjectJson(JSON.stringify(emptyFixture))
  assert.equal(validateProject(project), null)
  assert.equal(project.tasks.length, 0)
  assert.equal(project.nistControls.length, 0)
  assert.equal(project.technicalTests.length, 0)
  assert.equal(project.evidence.length, 0)
  assert.equal(project.residualRisks.length, 0)
})

test('el JSON real del proyecto cumple el esquema y conserva su planificación', async () => {
  const project = parseProjectJson(await readFile(new URL('../../../data/proyecto-05.json', import.meta.url), 'utf8'))
  assert.equal(validateProject(project), null)
  assert.equal(project.milestones.length, 4)
  assert.equal(project.teamMembers.length, 1)
  assert.equal(project.roles.length, 3)
  assert.equal(project.tasks.length, 20)
  assert.equal(project.problem.context.length > 0, true)
  assert.equal(project.cloud.alternatives.length > 0, true)
})
