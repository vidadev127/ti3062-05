import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmptyProject, createRecord, validateProject } from './data/projectModel.js'
import {
  buildValidationRecord, deletionBlocker, replaceValidationRecords, validationProblem, validationProgress,
} from './validationModel.js'

function caseProject() {
  const project = createEmptyProject()
  project.nistControls = [createRecord({ code: 'SC-7', name: 'Protección de límites' })]
  project.evidence = [createRecord({ title: 'Captura de prueba' })]
  project.problem.nonFunctionalRequirements = [createRecord({ code: 'RNF-03', title: 'Aislamiento' })]
  return project
}

function testRecord(project, fields = {}) {
  return buildValidationRecord({
    title: 'Acceso exterior', code: 'P1', objective: 'Verificar la aplicación', date: '2026-12-04',
    command: 'Acción observada', expectedResult: 'Operativa', actualResult: 'Operativa',
    status: 'aprobada',
    relationships: { controlIds: [project.nistControls[0].id], evidenceIds: [project.evidence[0].id] },
    ...fields,
  })
}

test('las secciones de validación empiezan vacías y no simulan resultados', () => {
  const blank = validationProgress(createEmptyProject())
  assert.deepEqual(blank, { tests: [], risks: 0, improvements: 0, dimensions: [], governance: [], unaddressedFailures: [] })
})

test('una prueba cerrada exige evidencia, control, resultado y un código único', () => {
  const project = caseProject()
  assert.match(validationProblem(project, 'technicalTests', testRecord(project, { actualResult: '' })), /resultado/)
  assert.match(validationProblem(project, 'technicalTests', testRecord(project, { relationships: {} })), /evidencia real/)
  assert.match(validationProblem(project, 'technicalTests', testRecord(project, { date: '2026-02-30' })), /fecha/)
  const stored = testRecord(project)
  project.technicalTests.push(stored)
  assert.equal(validationProblem(project, 'technicalTests', stored), null)
  assert.match(validationProblem(project, 'technicalTests', testRecord(project)), /Ya existe/)
  assert.deepEqual(validationProgress(project).tests, ['P1'])
})

test('un borrador no cuenta y una prueba fallida debe vincularse a su corrección', () => {
  const project = caseProject()
  const failed = testRecord(project, { status: 'fallida' })
  project.technicalTests.push(failed, testRecord(project, { code: 'P2', status: 'pendiente', actualResult: '' }))
  assert.deepEqual(validationProgress(project).tests, ['P1'])
  assert.deepEqual(validationProgress(project).unaddressedFailures.map(({ code }) => code), ['P1'])
  project.findings.push(buildValidationRecord({
    title: 'Hallazgo', description: 'Diferencia observada', impact: 'Interrupción', correction: 'Medida propuesta',
    classification: 'desviación',
    relationships: { testIds: [failed.id], requirementIds: [project.problem.nonFunctionalRequirements[0].id], controlIds: [project.nistControls[0].id] },
  }))
  assert.deepEqual(validationProgress(project).unaddressedFailures, [])
  assert.equal(deletionBlocker(project, failed.id), 'Hallazgo')
  assert.equal(deletionBlocker(project, project.findings[0].id), null)
})

test('se conserva la forma del JSON y los vínculos al editar un registro', () => {
  const project = caseProject()
  const record = testRecord(project)
  project.technicalTests.push(record)
  project.itGovernance.notes = 'Conclusión previa'
  const edited = buildValidationRecord({ ...record, title: '   Título actualizado   ' })
  const patch = replaceValidationRecords(project, 'technicalTests', [edited])
  assert.equal(edited.title, 'Título actualizado')
  assert.equal(edited.id, record.id)
  assert.equal(edited.createdAt, record.createdAt)
  assert.equal(patch.itGovernance.notes, 'Conclusión previa')
  assert.equal(validateProject({ ...project, ...patch }), null)
  assert.equal(deletionBlocker({ ...project, ...patch }, project.evidence[0].id), 'Título actualizado')
})
