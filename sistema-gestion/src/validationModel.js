import { createRecord } from './data/projectModel.js'

export const VALIDATION_TESTS = Object.freeze({
  P1: 'Acceso exterior a la aplicación: inserción y consulta',
  P2: 'Aislamiento de la base de datos desde el exterior',
  P3: 'Acceso a la base de datos desde web-05 con la cuenta de aplicación',
  P4: 'Ausencia de salida a Internet desde bd-05',
  P5: 'Rechazo de SSH con contraseña o como root',
  P6: 'Rechazo de SSH administrativo sin TOTP',
  P7: 'Permisos sudo limitados y evento registrado en auditoría',
  P8: 'Protección de los datos con el volumen LUKS cerrado',
})
export const REQUIRED_TESTS = Object.keys(VALIDATION_TESTS).slice(0, 4)
export const TEST_STATUSES = ['pendiente', 'aprobada', 'fallida']
export const FINDING_TYPES = ['falla', 'desviación', 'comportamiento esperado', 'riesgo']
export const CIA_DIMENSIONS = ['Confidencialidad', 'Integridad', 'Disponibilidad']
export const GOVERNANCE_DOMAINS = ['Identidad', 'Acceso', 'Monitoreo', 'Continuidad', 'Respaldo']
const areas = ['technicalTests', 'findings', 'ciaAnalysis', 'residualRisks', 'improvementActions']

export function validationDraft(project) {
  return {
    ...Object.fromEntries(areas.map((key) => [key, project[key] ?? []])),
    itGovernance: { ...project.itGovernance, notes: project.itGovernance?.notes ?? '', assessments: project.itGovernance?.assessments ?? [] },
  }
}

export function validationRecords(project, key) {
  return key === 'assessments' ? (project.itGovernance?.assessments ?? []) : (project[key] ?? [])
}

export function replaceValidationRecords(project, key, records) {
  const draft = validationDraft(project)
  return key === 'assessments'
    ? { ...draft, itGovernance: { ...draft.itGovernance, assessments: records } }
    : { ...draft, [key]: records }
}

export function linkedOptions(project) {
  return {
    requirementIds: [...(project.problem?.functionalRequirements ?? []), ...(project.problem?.nonFunctionalRequirements ?? [])],
    controlIds: project.nistControls ?? [],
    testIds: project.technicalTests ?? [],
    evidenceIds: project.evidence ?? [],
  }
}

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0
const validDate = (value) => !value || (typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value)
const hasLink = (record, type) => (record.relationships?.[type]?.length ?? 0) > 0

export function validationProblem(project, key, record) {
  if (!isFilled(record.title)) return 'Escribe un título.'
  for (const [field, options] of Object.entries(linkedOptions(project))) {
    const ids = record.relationships?.[field] ?? []
    if (ids.some((id) => !options.some((item) => item.id === id))) return 'Actualiza los vínculos: al menos un registro relacionado ya no existe.'
  }
  if (key === 'technicalTests') {
    if (!Object.hasOwn(VALIDATION_TESTS, record.code)) return 'Selecciona un código de P1 a P8.'
    if ((project.technicalTests ?? []).some((item) => item.code === record.code && item.id !== record.id)) return 'Ya existe una prueba con ese código. Edita el registro existente.'
    if (!TEST_STATUSES.includes(record.status)) return 'Selecciona un estado válido.'
    if (!validDate(record.date)) return 'La fecha no es válida.'
    if (record.status !== 'pendiente') {
      if (!['objective', 'command', 'expectedResult', 'actualResult'].every((field) => isFilled(record[field]))) return 'Para registrar una prueba como ejecutada, completa el objetivo, la acción o comando, y los resultados esperado y obtenido.'
      if (!hasLink(record, 'controlIds') || !hasLink(record, 'evidenceIds')) return 'Vincula un control NIST y una evidencia real antes de marcar la prueba como ejecutada.'
    }
  } else if (key === 'findings') {
    if (!FINDING_TYPES.includes(record.classification) || !isFilled(record.description) || !isFilled(record.impact)) return 'Completa la clasificación, la descripción y el impacto del hallazgo.'
    if (!hasLink(record, 'requirementIds') || !hasLink(record, 'controlIds')) return 'Relaciona el hallazgo con un RF/RNF y un control NIST.'
  } else if (key === 'ciaAnalysis') {
    if (!CIA_DIMENSIONS.includes(record.dimension) || !isFilled(record.description) || !isFilled(record.impact)) return 'Completa la dimensión, el análisis y el impacto.'
    if (!hasLink(record, 'controlIds')) return 'Relaciona la dimensión con el control NIST que la protege.'
  } else if (key === 'residualRisks') {
    if (!isFilled(record.description) || !isFilled(record.impact)) return 'Describe el riesgo que permanece y su impacto.'
  } else if (key === 'assessments') {
    if (!GOVERNANCE_DOMAINS.includes(record.domain) || !isFilled(record.detail)) return 'Indica un ámbito y explica su coherencia con el Gobierno TI.'
  } else if (key === 'improvementActions') {
    if (!isFilled(record.description) || !isFilled(record.impact)) return 'Describe la acción y su impacto esperado.'
    if (!hasLink(record, 'controlIds')) return 'Asocia la mejora con al menos un control NIST.'
  }
  return null
}

export function buildValidationRecord(fields) {
  const content = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]))
  return createRecord(content)
}

export function deletionBlocker(project, id) {
  // Walk the whole persisted object: evidence and other modules may link to an item.
  const checked = new WeakSet()
  function walk(value) {
    if (!value || typeof value !== 'object' || checked.has(value)) return null
    checked.add(value)
    if (value.id === id) return null
    if (Object.values(value.relationships ?? {}).some((ids) => Array.isArray(ids) && ids.includes(id))) {
      return value.title || value.name || value.code || 'otro registro'
    }
    for (const child of Object.values(value)) {
      const blocker = walk(child)
      if (blocker) return blocker
    }
    return null
  }
  return walk(project)
}

export function validationProgress(project) {
  const completeTest = (code) => (project.technicalTests ?? []).some((test) =>
    test.code === code && ['aprobada', 'fallida'].includes(test.status) && !validationProblem(project, 'technicalTests', test))
  const completeCount = (key) => validationRecords(project, key).filter((record) => !validationProblem(project, key, record)).length
  return {
    tests: REQUIRED_TESTS.filter(completeTest),
    risks: completeCount('residualRisks'),
    improvements: completeCount('improvementActions'),
    dimensions: CIA_DIMENSIONS.filter((dimension) => (project.ciaAnalysis ?? []).some((item) =>
      item.dimension === dimension && !validationProblem(project, 'ciaAnalysis', item))),
    governance: GOVERNANCE_DOMAINS.filter((domain) => (project.itGovernance?.assessments ?? []).some((item) =>
      item.domain === domain && !validationProblem(project, 'assessments', item))),
    unaddressedFailures: (project.technicalTests ?? []).filter((test) => test.status === 'fallida' &&
      !(project.findings ?? []).some((finding) => finding.relationships?.testIds?.includes(test.id) &&
        isFilled(finding.correction) && !validationProblem(project, 'findings', finding))),
  }
}
