import { getDashboardMetrics, validateProject } from './data/projectModel.js'

export const REPORT_SECTIONS = [
  'Portada',
  'Planificación y gestión',
  'Problemática y requerimientos',
  'Alternativas cloud y selección',
  'Controles NIST',
  'Implementación y evidencias',
  'Validación y hallazgos',
  'Evaluación final',
]

const list = (value) => Array.isArray(value) ? value : []
const plain = (value) => typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
const label = (item) => plain(item?.title || item?.name || item?.code)
const pair = (key, value) => [key, plain(value)]
const nonempty = (pairs) => pairs.filter(([, value]) => value)
const join = (...parts) => parts.map(plain).filter(Boolean).join(' · ')
const refIds = (item, key) => list(item?.relationships?.[key]).length ? item.relationships[key] : list(item?.[key])
const findName = (array, identifier) => label(list(array).find((item) => item.id === identifier))
const displayDate = (value) => {
  const text = plain(value)
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.split('-').reverse().join('-')
  if (!text || Number.isNaN(Date.parse(text))) return text
  return new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' }).format(new Date(text))
}

export function validReportUrl(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
  } catch { return false }
}

export function reportMetadata(project) {
  const metadata = project.project?.reportMetadata ?? {}
  return {
    ...metadata,
    author: plain(metadata.author) || list(project.teamMembers).map((item) => plain(item.name)).filter(Boolean).join(', '),
    siteUrl: plain(metadata.siteUrl),
    repositoryUrl: plain(metadata.repositoryUrl) || 'https://github.com/vidadev127/ti3062-05',
  }
}

export function reportChecklist(project, metadata = reportMetadata(project)) {
  const p = project.problem ?? {}, c = project.cloud ?? {}
  const controls = list(project.nistControls), tests = list(project.technicalTests)
  const evidence = list(project.evidence), evidIds = new Set(evidence.map((item) => item.id))
  const checkTest = (code) => tests.some((test) =>
    plain(test.code).toUpperCase() === code && (['aprobada', 'fallida'].includes(test.status) || (code === 'P2' && test.status === 'pendiente' && test.partialEvidence)) &&
    [test.objective, test.command, test.expectedResult, test.actualResult].every(plain) &&
    refIds(test, 'evidenceIds').some((id) => evidIds.has(id)) && refIds(test, 'controlIds').length > 0)
  const cia = list(project.ciaAnalysis)
  const risk = list(project.residualRisks)
  const action = list(project.improvementActions)
  return [
    { section: 0, status: 'Portada con autor y enlaces HTTPS', ready: !!metadata.author && !!metadata.siteUrl && !!metadata.repositoryUrl && validReportUrl(metadata.siteUrl) && validReportUrl(metadata.repositoryUrl) },
    { section: 1, status: 'Al menos 3 hitos y 10 tareas con responsable, rol y fechas', ready: list(project.milestones).length >= 3 && list(project.tasks).filter(t => t.responsibleId && t.role && t.startDate && (t.endDate || t.dueDate)).length >= 10 },
    { section: 2, status: 'Contexto, actores, procesos, necesidades, 3–5 características, 4 RF y 4 RNF', ready: !!plain(p.context) && [p.actors, p.affectedProcesses, p.criticalNeeds, p.dependencies, p.limitations].every(a => list(a).length) && list(p.keyCharacteristics).length >= 3 && list(p.keyCharacteristics).length <= 5 && list(p.functionalRequirements).length >= 4 && list(p.nonFunctionalRequirements).length >= 4 },
    { section: 3, status: 'Dos alternativas con costo, calculadora y decisión justificada', ready: list(c.alternatives).filter(a => a.calculatorUrl && plain(a.monthlyCost) && a.providerName).length >= 2 && !!c.decision?.selectedAlternativeId && !!plain(c.decision?.justification) },
    { section: 4, status: 'Al menos 3 controles NIST con riesgo, justificación, capa y requerimiento', ready: controls.filter(a => [a.code, a.risk, a.selectionJustification, a.applicationPoint, a.technologyLayer].every(plain) && list(a.functionalRequirementIds).length + list(a.nonFunctionalRequirementIds).length > 0).length >= 3 },
    { section: 5, status: 'Bitácora con evidencia y algún control implementado o verificado', ready: list(project.implementationLog).some(a => refIds(a, 'evidenceIds').some(id => evidIds.has(id))) && controls.some(a => ['implementado', 'verificado'].includes(a.status)) },
    { section: 6, status: 'P1–P4 con resultado, evidencia y control asociado; hallazgos registrados', ready: ['P1','P2','P3','P4'].every(checkTest) && list(project.findings).length > 0 },
    { section: 7, status: 'Tres dimensiones CIA, Gobierno TI, 3 riesgos y 3 mejoras', ready: new Set(cia.map(a => plain(a.dimension).toLowerCase()).filter(Boolean)).size >= 3 && (list(project.itGovernance?.assessments).length > 0 || !!plain(project.itGovernance?.notes)) && risk.length >= 3 && action.filter(a => refIds(a, 'controlIds').length).length >= 3 },
  ]
}

const subsetEvidence = (evidence) => evidence.map((item, index) => ({
  item, code: 'E' + String(index + 1).padStart(2, '0'),
}))

export function buildReportContent(project, { metadata = reportMetadata(project), generatedAt = new Date(), securityInventory } = {}) {
  const p = project.problem ?? {}, c = project.cloud ?? {}, decision = c.decision ?? {}
  const metrics = getDashboardMetrics(project)
  const evidence = subsetEvidence(list(project.evidence))
  const reqs = [...list(p.functionalRequirements), ...list(p.nonFunctionalRequirements)]
  const records = [...reqs, ...list(project.tasks), ...list(project.nistControls), ...list(project.technicalTests),
    ...list(project.findings), ...list(project.teamMembers), ...list(project.implementationLog)]
  const names = new Map(records.map(item => [item.id, join(item.code && item.code !== item.title ? item.code : '', label(item))]))
  evidence.forEach(({ item, code }) => names.set(item.id, join(code, label(item))))
  const related = (ids) => list(ids).map(id => names.get(id)).filter(Boolean).join('; ')
  const relations = (item) => nonempty([
    pair('Tareas', related(refIds(item, 'taskIds'))),
    pair('Controles NIST', related(refIds(item, 'controlIds'))),
    pair('Requerimientos', related(refIds(item, 'requirementIds'))),
    pair('Pruebas', related(refIds(item, 'testIds'))),
    pair('Evidencias', related(refIds(item, 'evidenceIds'))),
  ])
  const blocks = REPORT_SECTIONS.map((title, i) => ({ title, i, items: [] }))
  const put = (i, heading, pairs = [], options = {}) => blocks[i].items.push({
    heading, pairs: nonempty(pairs), ...options,
  })
  const group = (i, heading, rows, transform) => {
    put(i, heading, [], { level: 'group' })
    if (!list(rows).length) put(i, '', [pair('Estado', 'Sin registros ingresados.')])
    else list(rows).forEach((row, index) => {
      const result = transform(row, index)
      put(i, result.title, result.pairs, result.options)
    })
  }
  const labeledRecords = (i, heading, rows) => group(i, heading, rows, item => ({
    title: join(item.code, label(item)), pairs: [
      pair('Descripción', item.detail || item.description), pair('Categoría', item.category), ...relations(item),
    ],
  }))
  const registeredCodes = (ids) => related(ids)

  put(0, project.project?.solutionName || 'HydroSense Lite', [
    pair('Proyecto', project.project?.name),
    pair('Asignatura', project.project?.course),
    pair('Estudiante', metadata.author || 'Pendiente de registrar'),
    pair('Número de lista', project.project?.studentList),
    pair('Generado', displayDate(generatedAt.toISOString())),
    pair('Sistema publicado (dirección declarada)', metadata.siteUrl || 'Pendiente de registrar'),
    pair('Aplicación desplegada vigente', metadata.applicationUrl || 'Pendiente de registrar'),
    pair('Repositorio', metadata.repositoryUrl || 'Pendiente de registrar'),
  ])
  put(1, 'Avance de tareas', [pair('Completadas', metrics.taskCounts.completada + '/' + list(project.tasks).length + ' (' + metrics.progress + '%)')])
  group(1, 'Hitos y cronograma', project.milestones, h => ({
    title: label(h), pairs: [pair('Descripción', h.description), pair('Inicio', displayDate(h.startDate)),
      pair('Término', displayDate(h.endDate || h.dueDate))],
  }))
  group(1, 'Tareas por rol', [...list(project.tasks)].sort((a, b) => plain(a.role).localeCompare(plain(b.role), 'es') || plain(a.code).localeCompare(plain(b.code), 'es', {numeric:true})), t => ({
    title: join(t.code, label(t)), pairs: [
      pair('Detalle', t.description), pair('Rol', t.role), pair('Responsable', findName(project.teamMembers, t.responsibleId)),
      pair('Hito', findName(project.milestones, t.milestoneId)), pair('Inicio', displayDate(t.startDate)), pair('Término', displayDate(t.endDate || t.dueDate)),
      pair('Dependencias', related(t.dependencyIds ?? refIds(t, 'dependencyIds')) || 'Sin dependencias registradas'), pair('Estado', t.status),
    ],
  }))
  put(2, 'Contexto del problema', [pair('Contexto', p.context || 'Pendiente de registrar'), pair('Alcance', project.project?.scope)])
  labeledRecords(2, 'Actores', p.actors)
  labeledRecords(2, 'Procesos afectados', p.affectedProcesses)
  labeledRecords(2, 'Necesidades críticas', p.criticalNeeds)
  labeledRecords(2, 'Características clave', p.keyCharacteristics)
  labeledRecords(2, 'Requerimientos funcionales', p.functionalRequirements)
  labeledRecords(2, 'Requerimientos no funcionales', p.nonFunctionalRequirements)
  labeledRecords(2, 'Dependencias y componentes críticos', p.dependencies)
  labeledRecords(2, 'Limitaciones', p.limitations)

  group(3, 'Alternativas y comparación por criterio', c.alternatives, a => ({
    title: plain(a.providerName), pairs: [
      pair('Tipo de servicio', a.serviceType), pair('Servicios', a.relevantServices),
      pair('Compatibilidad', a.solutionCompatibility), pair('Seguridad', a.securityControls),
      pair('Disponibilidad y redundancia', a.availabilityRedundancy),
      pair('Costo mensual estimado', join(plain(a.monthlyCost), a.currency)),
      pair('Calculadora oficial', a.calculatorUrl), pair('Fecha de estimación', displayDate(a.estimateDate)),
      pair('Supuestos', a.estimateAssumptions), pair('Beneficios', a.benefits), pair('Limitaciones', a.limitations), pair('Riesgos', a.risks),
    ],
  }))
  if (list(project.accessControlMatrix).length) put(2, 'Matriz técnica de componentes y control de acceso', [], { table: { headers: ['Componente', 'Recurso protegido', 'Roles autorizados', 'Mecanismo', 'Riesgo', 'NIST'], rows: list(project.accessControlMatrix).map(a => [a.component, a.resource, a.authorized, a.mechanism, a.risk, a.controlCodes?.join(', ')]) } })
  const alternatives = list(c.alternatives)
  if (alternatives.length > 1) {
    const fields = [
      ['Tipo de servicio', 'serviceType'], ['Pertinencia', 'pertinence'], ['Compatibilidad técnica', 'solutionCompatibility'], ['Servicios principales', 'relevantServices'],
      ['Seguridad', 'securityControls'], ['Disponibilidad', 'availabilityRedundancy'],
      ['Beneficios', 'benefits'], ['Limitaciones', 'limitations'], ['Riesgos', 'risks'],
    ]
    put(3, 'Tabla comparativa', [], { table: { headers: ['Criterio', ...alternatives.map(a => plain(a.providerName))],
      rows: [...fields.map(([heading, field]) => [heading, ...alternatives.map(a => plain(a[field]))]),
        ['Costo mensual estimado', ...alternatives.map(a => join(plain(a.monthlyCost), a.currency))]],
    } })
  }
  if (list(c.comparisons).length) labeledRecords(3, 'Comparaciones complementarias registradas', c.comparisons)
  put(3, 'Decisión y Gobierno TI', [
    pair('Proveedor seleccionado', plain(alternatives.find(a => a.id === decision.selectedAlternativeId)?.providerName) || 'Pendiente de seleccionar'),
    pair('Justificación', decision.justification),
    pair('RF asociados', registeredCodes(decision.functionalRequirementIds)), pair('RNF asociados', registeredCodes(decision.nonFunctionalRequirementIds)),
    pair('Impacto técnico y de Gobierno TI', project.cloud?.selectionImpact),
  ])
  const nist = list(project.nistControls)
  put(4, 'Estado de implementación', [pair('Controles registrados', nist.length), pair('Implementados o verificados', metrics.implementedControls)])
  group(4, 'Controles seleccionados e integración por capas', [...nist].sort((a,b) => plain(a.technologyLayer).localeCompare(plain(b.technologyLayer), 'es')), a => ({
    title: join(a.code, label(a)), pairs: [
      pair('Capa tecnológica', a.technologyLayer), pair('Punto de aplicación y componentes', a.applicationPoint),
      pair('Descripción', a.description), pair('Riesgo mitigado', a.risk), pair('Justificación', a.selectionJustification),
      pair('Medida de implementación', a.implementationMeasure), pair('Integración por capas', a.layerIntegration), pair('Impacto técnico', a.technicalImpact),
      pair('Requerimientos asociados', related([...list(a.functionalRequirementIds), ...list(a.nonFunctionalRequirementIds)])),
      pair('Estado', a.status), ...relations(a),
    ],
  }))
  if (securityInventory) {
    const utc = value => value ? `${value.replace('T', ' ').replace(/Z$/, '')} UTC` : 'No disponible'
    const departments = securityInventory.departments
    const departmentRows = list(departments?.rows)
    put(5, 'Estado actual de la base de datos', departments?.capturedAt ? [
      pair('Total de departamentos registrados', departmentRows.length),
      pair('Fecha y hora de actualización', utc(departments.capturedAt)),
      pair('Origen', 'Consulta de solo lectura a HydroSense Lite en BD-05.'),
    ] : [pair('Estado', 'No actualizado'), pair('Error', departments?.error || securityInventory.error)], departmentRows.length ? {
      level: 'group', table: { headers: ['Código del departamento', 'Nombre del departamento'], rows: departmentRows.map(row => [row.code, row.name]) },
    } : { level: 'group' })
    put(5, 'Estado actual de la seguridad de la infraestructura', [
      pair('Solicitud', utc(securityInventory.requestedAt)),
      pair('Actualización', 'Consulta HTTPS autenticada al generar el PDF; no se publican filas históricas.'),
      pair('Error', securityInventory.error),
    ], { level: 'group' })
    const state = { current: 'Actualizado', partial: 'Parcial', unavailable: 'No actualizado' }
    for (const source of securityInventory.sources) {
      put(5, source.source, [pair('Estado', state[source.state]), pair('Host recolector', source.host),
        pair('Captura posterior a (reloj de origen)', source.freshAfter ? utc(source.freshAfter) : ''),
        pair('Captura iniciada', utc(source.startedAt)), pair('Captura finalizada', utc(source.finishedAt)),
        pair('Última consulta válida de algún control de esta fuente', utc(source.lastValidAt)), pair('Error', source.error)], { level: 'group' })
      for (const section of source.sections) {
        const isCurrent = (source.state === 'current' || source.state === 'partial') && !section.error
        const rows = isCurrent ? list(section.rows) : []
        put(5, section.title, [pair('Estado', isCurrent ? 'Actualizado' : 'No actualizado'),
          pair('Última consulta válida', utc(section.lastValidAt)), pair('Error', section.error),
          pair('Resultado', isCurrent && !rows.length ? 'Sin registros en la consulta actual.' : '')],
        rows.length ? { table: { headers: section.columns, rows: rows.map(row => row.map(plain)) } } : {})
      }
    }
  }
  const log = list(project.implementationLog)
  group(5, 'Bitácora: topología, reglas, endurecimiento y disponibilidad', [...log].sort((a,b) => join(a.date,a.time).localeCompare(join(b.date,b.time))), a => ({
    title: join(displayDate(a.date), a.time, label(a)), pairs: [
      pair('Responsable', related(refIds(a, 'responsibleIds')) || a.responsible),
      pair('Rol', a.role), pair('Componente', a.component), pair('Capa', a.layer || a.technologyLayer),
      pair('Descripción', a.description), pair('Procedimiento o configuración', a.procedure || a.command),
      pair('Resultado', a.result), pair('Observaciones', a.observations), ...relations(a),
    ],
  }))
  group(5, 'Índice y anexos de evidencia', evidence, ({item, code}) => ({
    title: join(code, label(item)), pairs: [
      pair('Descripción', item.description), pair('Indicadores', list(item.indicatorCodes).join(', ')), pair('Estado de captura', item.capturedState), pair('Revisión de seguridad', item.securityReview), pair('Archivo', item.fileName || item.filename),
      pair('URL o ubicación', item.url || item.reference), ...relations(item),
      pair('Registros que la citan', related([...log, ...list(project.technicalTests), ...list(project.findings), ...list(project.ciaAnalysis), ...list(project.improvementActions)]
        .filter(record => refIds(record, 'evidenceIds').includes(item.id)).map(record => record.id))),
    ], options: { evidence: item },
  }))
  if (project.infrastructureSummary) put(5, 'Descripción técnica centralizada de infraestructura', Object.entries(project.infrastructureSummary).filter(([key]) => key !== 'title').map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value) : value]))
  if (list(project.architectureDecisions).length) labeledRecords(5, 'Decisiones de arquitectura y trazabilidad', project.architectureDecisions)
  if (list(project.timelineVisual).length) put(1, 'Cronograma planificado vs. ejecución real', [], { table: { headers: ['Actividad', 'Planificado', 'Real'], rows: project.timelineVisual.map(x => [x.activity, x.planned, x.actual]) } })
  const tests = list(project.technicalTests)
  put(6, 'Resultados registrados', [
    pair('Pruebas aprobadas', metrics.passedTests), pair('Pruebas fallidas', metrics.failedTests),
    pair('P1–P4 sin resultado documentado', ['P1','P2','P3','P4'].filter(code => !tests.some(t => t.code === code && t.actualResult && t.status !== 'pendiente')).join(', ')),
  ])
  group(6, 'Pruebas técnicas', tests, a => ({
    title: join(a.code, label(a)), pairs: [
      pair('Fecha', displayDate(a.date)), pair('Objetivo', a.objective), pair('Comando o procedimiento ejecutado', a.command),
      pair('Resultado esperado', a.expectedResult), pair('Resultado obtenido', a.actualResult), pair('Estado', a.status), pair('Cobertura de evidencia', a.partialEvidence ? 'Parcial; pendiente de verificación externa' : ''), ...relations(a),
    ],
  }))
  group(6, 'Hallazgos y contraste con NIST', project.findings, a => ({
    title: join(a.classification, label(a)), pairs: [
      pair('Hallazgo', a.description), pair('Impacto', a.impact), pair('Corrección o mejora', a.correction), ...relations(a),
    ],
  }))
  group(7, 'Confidencialidad, integridad y disponibilidad', project.ciaAnalysis, a => ({
    title: join(a.dimension, label(a)), pairs: [pair('Análisis', a.description || a.detail), pair('Impacto operativo', a.impact), ...relations(a)],
  }))
  group(7, 'Riesgos residuales', project.residualRisks, a => ({
    title: label(a), pairs: [pair('Riesgo', a.description), pair('Impacto', a.impact), pair('Mitigación', a.mitigation), ...relations(a)],
  }))
  if (plain(project.itGovernance?.notes)) put(7, 'Notas de Gobierno TI', [pair('Evaluación', project.itGovernance.notes)])
  group(7, 'Gobierno TI por ámbito', project.itGovernance?.assessments, a => ({
    title: join(a.domain, label(a)), pairs: [pair('Evaluación', a.detail || a.description), pair('Impacto', a.impact), ...relations(a)],
  }))
  group(7, 'Acciones de mejora', project.improvementActions, a => ({
    title: label(a), pairs: [pair('Acción', a.description), pair('Impacto esperado u observado', a.impact), ...relations(a)],
  }))
  group(6, 'Detalle causal y resultado posterior de hallazgos', project.findings, a => ({
    title: join(a.classification, label(a)), pairs: [pair('Comportamiento observado', a.observedBehavior), pair('Causa comprobada', a.verifiedCause), pair('Resultado posterior', a.resultAfter)],
  }))
  group(7, 'Justificación de acciones de mejora', project.improvementActions, a => ({
    title: label(a), pairs: [pair('Problema', a.problem), pair('Propuesta', a.proposal), pair('Justificación técnica', a.justification), pair('Beneficio esperado', a.expectedBenefit)],
  }))
  return blocks
}

function safeText(value) {
  return plain(value).normalize('NFC').replace(/[→⇒]/g, ' > ').replace(/[≥]/g, '>=')
    .replace(/[≤]/g, '<=').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

async function localImage(record) {
  if (!record?.data) return null
  const data = record.data
  if (typeof Blob !== 'undefined' && data instanceof Blob && data.size <= 6 * 1024 * 1024 && /^(image\/png|image\/jpeg)$/.test(data.type || record.mediaType || '')) {
    return { bytes: new Uint8Array(await data.arrayBuffer()), type: (data.type || record.mediaType).endsWith('png') ? 'PNG' : 'JPEG' }
  }
  if (typeof data === 'string') {
    const match = /^data:image\/(png|jpeg);base64,([a-z\d+/=\s]+)$/i.exec(data)
    if (match && match[2].length <= 8 * 1024 * 1024) {
      return { bytes: Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0)), type: match[1].toUpperCase() }
    }
  }
  return null
}

export async function generateTechnicalPdf(project, { metadata = reportMetadata(project), generatedAt = new Date(), securityInventory } = {}) {
  const validationError = validateProject(project)
  if (validationError) throw new Error(validationError)
  if (![metadata.siteUrl, metadata.repositoryUrl].every(validReportUrl)) throw new Error('Usa URLs HTTPS válidas en la portada.')
  const content = buildReportContent(project, { metadata, generatedAt, securityInventory })
  const ready = reportChecklist(project, metadata).every((item) => item.ready)
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ format:'a4', unit:'mm', compress:true })
  const width = 210, height = 297, pad = 19, bottom = 274, bodyW = width - 2 * pad
  const ink = '#262629', light = '#535359', red = '#a52230'
  const pale = '#f1f1f2', rule = '#d4d4d7', striped = '#fafafa'
  let y = 0
  let section = content[0]
  doc.setProperties({
    title: 'Documento técnico ' + safeText(project.project.code),
    author: safeText(metadata.author), subject: 'Gestión de Seguridad de la Información',
  })
  doc.setCreationDate(generatedAt)

  function header(continued = false) {
    doc.setDrawColor(red)
    doc.setLineWidth(0.65)
    doc.line(pad, 13, pad + 12, 13)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(light)
    doc.text(safeText((project.project.code || 'TI3062-05') + '  /  DOCUMENTO TÉCNICO'), pad + 16, 14)
    if (!ready) {
      doc.setTextColor(red)
      doc.text('BORRADOR', width - pad, 14, { align: 'right' })
    }
    doc.setDrawColor(rule)
    doc.setLineWidth(0.25)
    doc.line(pad, 20, width - pad, 20)
    if (section.i === 0 && !continued) {
      y = 42
      return
    }
    doc.setTextColor(ink)
    doc.setFontSize(continued ? 11 : 17)
    doc.text(safeText(section.i + ' · ' + section.title + (continued ? ' (continuación)' : '')), pad, 31)
    y = continued ? 39 : 44
  }
  function nextPage() { doc.addPage(); header(true) }
  function ensure(size) { if (y + size > bottom) nextPage() }
  function wrap(value, maxW, size, weight = 'normal') {
    doc.setFont('helvetica', weight)
    doc.setFontSize(size)
    return doc.splitTextToSize(safeText(value), maxW)
  }
  function lines(value, { size = 10, weight = 'normal', color = ink, indent = 0, spacing = 4.7 } = {}) {
    if (!value) return
    const lines = wrap(value, bodyW - indent, size, weight)
    for (const line of lines) {
      ensure(spacing)
      doc.setFont('helvetica', weight)
      doc.setFontSize(size)
      doc.setTextColor(color)
      doc.text(line, pad + indent, y)
      y += spacing
    }
  }
  function cover(entry) {
    lines('0 · Portada', { size: 9, weight: 'bold', color: red, spacing: 5 })
    y += 8
    lines(entry.heading, { size: 31, weight: 'bold', spacing: 13 })
    lines('Documento técnico', { size: 17, color: light, spacing: 8 })
    y += 7
    doc.setDrawColor(red)
    doc.setLineWidth(0.65)
    doc.line(pad, y, pad + 33, y)
    y += 12
    const labelWidth = 50
    for (const [key, value] of entry.pairs) {
      const keys = wrap(key, labelWidth - 5, 9.5, 'bold')
      const values = wrap(value, bodyW - labelWidth - 6, 10.5)
      const rowHeight = 6 + Math.max(keys.length, values.length) * 5
      ensure(rowHeight)
      doc.setDrawColor(rule)
      doc.setLineWidth(0.25)
      doc.line(pad, y, width - pad, y)
      doc.setTextColor(light)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      keys.forEach((line, i) => doc.text(line, pad + 1, y + 6 + i * 5))
      doc.setTextColor(ink)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10.5)
      values.forEach((line, i) => doc.text(line, pad + labelWidth, y + 6 + i * 5))
      y += rowHeight
    }
    doc.setDrawColor(rule)
    doc.line(pad, y, width - pad, y)
    y += 10
  }
  function box(value, group) {
    if (!value) return
    y += group ? 4 : 1.3
    ensure(group ? 17 : 12)
    if (group) {
      doc.setFillColor(pale)
      doc.rect(pad, y - 3.7, bodyW, 6.8, 'F')
      doc.setFillColor(red)
      doc.rect(pad, y - 3.7, 0.8, 6.8, 'F')
    }
    lines(value, { size: group ? 11 : 10.2, weight: 'bold', color: ink, indent: group ? 3 : 0, spacing: 5.4 })
  }
  function table(data) {
    const headers = data.headers, cols = headers.length
    if (cols > 5) {
      data.rows.forEach((row) => {
        box(row[0], false)
        row.slice(1).forEach((value, i) => lines(headers[i + 1] + ': ' + (value || 'Sin registro')))
      })
      return
    }
    const widths = cols === 1 ? [bodyW] : [36, ...Array(cols - 1).fill((bodyW - 36) / (cols - 1))]
    const lineH = 4.1
    function drawRow(row, heading = false, alternate = false) {
      const matrix = row.map((value, col) => wrap(value || 'Sin registro', widths[col] - 4, 8.5, heading ? 'bold' : 'normal'))
      const count = Math.max(...matrix.map(cell => cell.length))
      let offset = 0
      while (offset < count) {
        if (bottom - y < 12) nextPage()
        const canFit = Math.max(1, Math.floor((bottom - y - 5) / lineH))
        const used = Math.min(canFit, count - offset)
        const h = 5 + used * lineH
        let x = pad
        doc.setDrawColor(rule)
        doc.setLineWidth(0.25)
        matrix.forEach((cell, col) => {
          if (heading || alternate) doc.setFillColor(heading ? pale : striped)
          doc.rect(x, y, widths[col], h, heading || alternate ? 'FD' : 'S')
          doc.setFont('helvetica', heading ? 'bold' : 'normal')
          doc.setFontSize(8.5)
          doc.setTextColor(ink)
          cell.slice(offset, offset + used).forEach((line, index) => doc.text(line, x + 2, y + 4.6 + index * lineH))
          x += widths[col]
        })
        y += h
        offset += used
        if (offset < count) nextPage()
      }
    }
    ensure(24)
    drawRow(headers, true)
    data.rows.forEach((row, i) => drawRow(row, false, i % 2 === 0))
    y += 3
  }
  async function addEvidence(record) {
    if (!record?.data) return
    try {
      const image = await localImage(record)
      if (!image) {
        lines('El archivo adjunto queda referenciado en el JSON; este formato no se incrusta en el PDF.', { color:light, size:9 })
        return
      }
      const dimensions = doc.getImageProperties(image.bytes)
      if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > 24_000_000) throw new Error('Dimensiones de imagen no válidas.')
      const scale = Math.min(bodyW / dimensions.width, 118 / dimensions.height)
      const h = dimensions.height * scale, w = dimensions.width * scale
      ensure(h + 9)
      const x = pad + (bodyW - w) / 2
      doc.addImage(image.bytes, image.type, x, y, w, h)
      y += h + 6
    } catch {
      lines('No se pudo dibujar la captura; el archivo original sigue referenciado en el JSON.', { size:9, color:light })
    }
  }

  for (const block of content) {
    section = block
    if (block.i > 0) doc.addPage()
    header()
    for (const entry of block.items) {
      if (block.i === 0) { cover(entry); continue }
      box(entry.heading, entry.level === 'group')
      for (const [key, value] of entry.pairs) lines(key + ': ' + value)
      if (entry.table) table(entry.table)
      if (entry.evidence) await addEvidence(entry.evidence)
      y += 1
    }
    if (block.i === 0) {
      y += 5
      lines(ready ? 'Generado desde los datos registrados en el sistema de gestión.' :
        'Documento de trabajo: faltan registros o evidencias para la entrega final.', { size:10, color:light })
    }
  }
  const pages = doc.getNumberOfPages()
  for (let n = 1; n <= pages; n += 1) {
    doc.setPage(n)
    doc.setDrawColor(rule)
    doc.setLineWidth(0.25)
    doc.line(pad, 282, width - pad, 282)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(light)
    doc.text(safeText((project.project.solutionName || 'HydroSense Lite') + ' / ' + (ready ? 'Documento técnico' : 'Borrador')), pad, height - 10)
    doc.setTextColor(ink)
    doc.text(n + ' / ' + pages, width - pad, height - 10, { align:'right' })
  }
  return {
    bytes: doc.output('arraybuffer'), ready, pages,
    filename: 'TI3062-05_Documento_Tecnico' + (ready ? '' : '_BORRADOR') + '.pdf',
  }
}

export function downloadTechnicalPdf({ bytes, filename }) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
