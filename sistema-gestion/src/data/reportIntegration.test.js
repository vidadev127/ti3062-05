import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import 'fake-indexeddb/auto'
import { createRecord, makeExportSnapshot, parseProjectJson } from './projectModel.js'
import { loadProject, replaceProject, saveImplementationDraft, saveReportMetadata, saveValidationDraft } from './projectStore.js'
import { buildReportContent, generateTechnicalPdf, reportChecklist, reportMetadata, REPORT_SECTIONS } from '../reportPdf.js'

const realProject = async () => parseProjectJson(await readFile(new URL('../../../data/proyecto-05.json', import.meta.url), 'utf8'))

test('una nueva consulta cambia la tabla y el total del PDF sin alterar las demás secciones', async () => {
  const base = await realProject()
  const before = {
    capturedAt: '2026-12-10T15:00:00.000Z',
    departments: [{ code: 'TEST-1', name: 'Departamento de prueba' }],
  }
  const after = { capturedAt: '2026-12-10T15:01:00.000Z',
    departments: [...before.departments, { code: 'TEST-2', name: 'Nuevo departamento sin lecturas' }] }
  const generatedAt = new Date('2026-12-10T15:02:00.000Z')
  const first = buildReportContent(base, { generatedAt, departmentSnapshot: before })
  const second = buildReportContent(base, { generatedAt, departmentSnapshot: after })
  const section = report => report[5].items.find(item => item.heading === 'Estado actual de la base de datos')
  assert.deepEqual(section(first).table.rows, [['TEST-1', 'Departamento de prueba']])
  assert.deepEqual(section(second).table.rows[1], ['TEST-2', 'Nuevo departamento sin lecturas'])
  assert.deepEqual(section(second).pairs[0], ['Total de departamentos registrados', '2'])
  assert.notEqual(section(first).pairs[1][1], section(second).pairs[1][1])
  for (const index of [0, 1, 2, 3, 4, 6, 7]) assert.deepEqual(first[index], second[index])
  const a = await generateTechnicalPdf(base, { generatedAt, departmentSnapshot: before })
  const b = await generateTechnicalPdf(base, { generatedAt, departmentSnapshot: after })
  assert.notDeepEqual(Buffer.from(a.bytes), Buffer.from(b.bytes))
})

test('el PDF tiene ocho secciones, dice borrador y refleja una edición del JSON', async () => {
  const before = await realProject()
  const date = new Date('2026-12-06T15:00:00Z')
  const after = structuredClone(before)
  after.problem.context += ' Texto cambiado para verificar el PDF.'
  const first = buildReportContent(before, { generatedAt: date })
  const second = buildReportContent(after, { generatedAt: date })
  assert.deepEqual(first.map(s => s.title), REPORT_SECTIONS)
  assert.notDeepEqual(first[2], second[2])
  assert.deepEqual(first[3], second[3])
  assert.ok(reportChecklist(before).every(item => item.ready))
  const a = await generateTechnicalPdf(before, { generatedAt: date })
  const b = await generateTechnicalPdf(after, { generatedAt: date })
  assert.equal(a.ready, true)
  assert.doesNotMatch(a.filename, /BORRADOR\.pdf$/)
  assert.equal(Buffer.from(a.bytes).subarray(0, 5).toString(), '%PDF-')
  assert.ok(a.pages >= 8)
  assert.notDeepEqual(Buffer.from(a.bytes), Buffer.from(b.bytes))
})

test('bitácora, validación y portada conservan las secciones previas y viajan en el JSON', async () => {
  const base = await realProject()
  const isolated = structuredClone(base)
  isolated.nistControls = isolated.nistControls.map(control => ({ ...control, relationships: { ...control.relationships, evidenceIds: [] } }))
  isolated.technicalTests = isolated.technicalTests.map(test => ({ ...test, relationships: { ...test.relationships, evidenceIds: [] } }))
  isolated.findings = isolated.findings.map(finding => ({ ...finding, relationships: { ...finding.relationships, evidenceIds: [] } }))
  isolated.tasks = isolated.tasks.map(task => ({ ...task, relationships: { ...task.relationships, testIds: [], evidenceIds: [] } }))
  isolated.nistControls = isolated.nistControls.map(control => ({ ...control, relationships: { ...control.relationships, testIds: [] } }))
  isolated.problem.functionalRequirements = isolated.problem.functionalRequirements.map(requirement => ({ ...requirement, relationships: { ...requirement.relationships, testIds: [] } }))
  isolated.problem.nonFunctionalRequirements = isolated.problem.nonFunctionalRequirements.map(requirement => ({ ...requirement, relationships: { ...requirement.relationships, testIds: [] } }))
  await replaceProject(isolated)
  const controlId = base.nistControls[0].id
  const evidence = createRecord({
    title: 'Captura de prueba (fixture)', description: 'Dato de prueba sin secretos', fileName: 'fixture.png',
    mediaType: 'image/png',
    data: new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDxYAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }),
    relationships: { controlIds: [controlId] },
  })
  const activity = createRecord({ date: '2026-12-06', title: 'Bitácora: registro ficticio de prueba', result: 'Fixture', relationships: { evidenceIds: [evidence.id] } })
  await saveImplementationDraft({ implementationLog: [activity], evidence: [evidence] })
  const verification = createRecord({
    title: 'Prueba de interfaz', code: 'P1', status: 'aprobada', objective: 'Simular el flujo en un test',
    command: 'Prueba automatizada de fixture', expectedResult: 'Fixture', actualResult: 'Dato de test, no de AWS',
    relationships: { evidenceIds: [evidence.id], controlIds: [controlId] },
  })
  await Promise.all([
    saveValidationDraft({
      technicalTests: [verification], findings: [], ciaAnalysis: [], residualRisks: [],
      itGovernance: { assessments: [], notes: 'Nota de prueba' }, improvementActions: [],
    }),
    saveReportMetadata({ author: 'Estudiante de prueba', siteUrl: 'https://ejemplo.invalid/', repositoryUrl: 'https://github.com/vidadev127/ti3062-05' }),
  ])
  const current = await loadProject()
  assert.deepEqual(current.problem, isolated.problem)
  assert.deepEqual(current.nistControls, isolated.nistControls)
  assert.equal(reportMetadata(current).author, 'Estudiante de prueba')
  assert.equal(current.project.reportMetadata.applicationUrl, base.project.reportMetadata.applicationUrl)
  assert.equal(current.project.reportMetadata.pendingVerifications[0], base.project.reportMetadata.pendingVerifications[0])
  const result = parseProjectJson(JSON.stringify(await makeExportSnapshot(current)))
  assert.equal(result.implementationLog[0].id, activity.id)
  assert.equal(result.technicalTests[0].id, verification.id)
  assert.ok(result.evidence[0].data instanceof Blob)
  assert.equal(result.evidence[0].data.size, evidence.data.size)
  assert.equal(result.accessControlMatrix.length, base.accessControlMatrix.length)
  assert.equal(result.timelineVisual.length, base.timelineVisual.length)
  assert.equal(result.infrastructureSummary.web, base.infrastructureSummary.web)
  assert.equal(result.cloud.alternatives[0].pertinence, base.cloud.alternatives[0].pertinence)
  const t17 = result.tasks.find((task) => task.code === 'T17')
  const t17Controls = new Set(t17.relationships.controlIds)
  assert.ok(result.nistControls.filter((control) => ['SC-28', 'CP-9'].includes(control.code)).every((control) => t17Controls.has(control.id)))
  const sections = buildReportContent(result)
  assert.ok(sections[5].items.some(item => item.evidence?.id === evidence.id))
  assert.match(JSON.stringify(sections[6]), /Dato de test, no de AWS/)
  await assert.rejects(() => saveImplementationDraft({ implementationLog: [], evidence: [] }), /identificador inexistente/)
  assert.equal((await loadProject()).evidence.length, 1)
  await assert.rejects(() => saveReportMetadata({ author: 'Test', siteUrl: 'http://ejemplo.invalid', repositoryUrl: '' }), /HTTPS/)
})
