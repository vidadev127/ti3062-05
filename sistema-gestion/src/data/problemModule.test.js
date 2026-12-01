import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmptyProject } from './projectModel.js'
import { createProblemEntry, nextRequirementCode, problemCompletionIssues } from './problemModule.js'

test('la numeración de requerimientos continúa desde el mayor código registrado', () => {
  assert.equal(nextRequirementCode([{ code: 'RF-01' }, { code: 'RF-08' }]), 'RF-09')
  assert.equal(nextRequirementCode([], 'RNF'), 'RNF-01')
})

test('los registros nuevos tienen ID y relaciones para vinculación futura', () => {
  const record = createProblemEntry({ title: 'Ejemplo de prueba' })
  assert.ok(record.id)
  assert.deepEqual(record.relationships.requirementIds, [])
})

test('el proyecto vacío informa criterios pendientes sin insertar contenido', () => {
  const project = createEmptyProject()
  const issues = problemCompletionIssues(project.problem)
  assert.equal(project.problem.context, '')
  assert.equal(project.problem.functionalRequirements.length, 0)
  assert.ok(issues.some((issue) => issue.includes('entre 3 y 5')))
  assert.ok(issues.some((issue) => issue.includes('al menos 4')))
  assert.ok(issues.some((issue) => issue.includes('seguridad')))
})

