import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmptyProject, createRecord, makeExportSnapshot, parseProjectJson, validateProject } from './data/projectModel.js'
import { formatEvidence, formatImplementation, inspectEvidenceFile, isRecordReferenced, safeEvidenceLocation } from './implementationModel.js'

function fixture() {
  const project = createEmptyProject()
  project.teamMembers = [createRecord({ name: 'Vida', role: 'administración' })]
  project.tasks = [createRecord({ code: 'T01', title: 'Configuración' })]
  project.nistControls = [createRecord({ code: 'AC-6', name: 'Privilegio mínimo' })]
  return project
}
const png = () => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])], 'captura.png', { type: 'image/png' })

test('bitácora valida fecha, responsable y referencias antes de persistir', () => {
  const project = fixture()
  const form = {
    date: '2026-12-06', time: '07:45', title: 'Actividad real', description: 'Descripción real', component: 'web-05',
    role: 'administración', result: 'Resultado registrado', relationships: { responsibleIds: [project.teamMembers[0].id], taskIds: [project.tasks[0].id, project.tasks[0].id] },
  }
  const entry = formatImplementation(project, form)
  assert.equal(entry.role, 'administración')
  assert.deepEqual(entry.relationships.taskIds, [project.tasks[0].id])
  assert.equal(formatImplementation(project, { ...entry, result: 'Actualizado' }).id, entry.id)
  assert.throws(() => formatImplementation(project, { ...form, date: '2026-02-30' }), /fecha válida/)
  assert.throws(() => formatImplementation(project, { ...form, relationships: { responsibleIds: [] } }), /responsable/)
  assert.throws(() => formatImplementation(project, { ...form, relationships: { ...form.relationships, taskIds: ['incorrecto'] } }), /ya no existe/)
})

test('evidencia acepta solo ubicaciones HTTPS normales o dentro de evidencias/', () => {
  assert.equal(safeEvidenceLocation('evidencias/verificacion.png'), 'evidencias/verificacion.png')
  assert.equal(safeEvidenceLocation('https://example.org/captura.pdf'), 'https://example.org/captura.pdf')
  for (const unsafe of ['javascript:alert(1)', 'data:text/html,x', 'http://example.org/x', 'evidencias/../secreto', 'https://user:pass@example.org/x', 'https://example.org/x?token=123']) {
    assert.throws(() => safeEvidenceLocation(unsafe), /HTTPS/)
  }
})

test('adjuntos seguros se preservan al exportar e importar JSON con relaciones', async () => {
  const project = fixture()
  const form = { title: 'Captura', description: 'Descripción de la captura', relationships: { taskIds: [project.tasks[0].id] } }
  const evidence = await formatEvidence(project, form, png())
  project.evidence = [evidence]
  assert.ok(evidence.data instanceof Blob)
  assert.equal(validateProject(project), null)
  const restored = parseProjectJson(JSON.stringify(await makeExportSnapshot(project)))
  assert.ok(restored.evidence[0].data instanceof Blob)
  assert.equal(restored.evidence[0].data.size, png().size)
  assert.deepEqual(restored.evidence[0].relationships.taskIds, [project.tasks[0].id])
  await assert.rejects(formatEvidence(project, { ...form, relationships: {} }, png()), /tarea o a un control/)
  await assert.rejects(inspectEvidenceFile(new File(['<svg>'], 'captura.svg', { type: 'image/svg+xml' })), /PNG\/JPG/)
  await assert.rejects(inspectEvidenceFile(new File(['PDF no real'], 'captura.pdf', { type: 'application/pdf' })), /no coincide/)
})

test('protege evidencia usada por la validación o por otro registro', () => {
  const project = fixture()
  const evidence = createRecord({ title: 'Evidencia' })
  project.evidence = [evidence]
  assert.equal(isRecordReferenced(project, evidence.id), false)
  project.technicalTests = [createRecord({ relationships: { evidenceIds: [evidence.id] } })]
  assert.equal(isRecordReferenced(project, evidence.id), true)
})
