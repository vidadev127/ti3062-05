import { createRecord } from './projectModel.js'

export const problemLists = [
  { key: 'actors', label: 'Actores involucrados', title: 'Actor', detail: 'Rol o participación' },
  { key: 'affectedProcesses', label: 'Procesos afectados', title: 'Proceso', detail: 'Descripción' },
  { key: 'criticalNeeds', label: 'Necesidades críticas', title: 'Necesidad', detail: 'Descripción' },
  { key: 'keyCharacteristics', label: 'Características clave del problema', title: 'Característica', detail: 'Descripción', maximum: 5 },
  { key: 'dependencies', label: 'Dependencias y componentes críticos', title: 'Dependencia o componente', detail: 'Descripción' },
  { key: 'limitations', label: 'Limitaciones técnicas y normativas', title: 'Limitación', detail: 'Descripción' },
]

export function nextRequirementCode(records = [], prefix = 'RF') {
  const max = records.reduce((highest, record) => {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(record.code ?? '')
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 0)
  return `${prefix}-${String(max + 1).padStart(2, '0')}`
}

export function createProblemEntry(fields) {
  return createRecord(fields)
}

export function problemCompletionIssues(problem) {
  const issues = []
  const characteristics = problem.keyCharacteristics.length
  if (characteristics < 3 || characteristics > 5) issues.push('Características clave: se requieren entre 3 y 5 registros.')
  if (problem.functionalRequirements.length < 4) issues.push('Requerimientos funcionales: se requieren al menos 4 registros.')
  if (problem.nonFunctionalRequirements.length < 4) issues.push('Requerimientos no funcionales: se requieren al menos 4 registros.')
  const categories = new Set(problem.nonFunctionalRequirements.map((item) => item.category))
  for (const [category, label] of [['seguridad', 'seguridad'], ['disponibilidad', 'disponibilidad'], ['rendimiento', 'rendimiento']]) {
    if (!categories.has(category)) issues.push(`Requerimientos no funcionales: considerar ${label}.`)
  }
  return issues
}
