export const PROJECT_ID = 'ti3062-05'
export const PROJECT_SCHEMA_VERSION = 1
export const PLANNING_ROLES = ['administración', 'desarrollo', 'auditoría']
export const TASK_STATUSES = ['pendiente', 'en progreso', 'bloqueada', 'completada']
export const NIST_CONTROL_STATUSES = ['pendiente', 'en implementación', 'implementado', 'verificado']
export const NIST_LAYERS = ['aplicación', 'sistema operativo', 'red', 'base de datos', 'infraestructura']

export function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const relationFields = ['milestoneIds', 'taskIds', 'requirementIds', 'controlIds', 'testIds', 'findingIds', 'evidenceIds', 'riskIds', 'improvementActionIds', 'responsibleIds', 'roleIds', 'dependencyIds', 'linkedRecordIds']

export function createRecord(fields = {}) {
  const relations = Object.fromEntries(relationFields.map((field) => [field, []]))
  return { id: createId(), createdAt: new Date().toISOString(), ...fields, relationships: { ...relations, ...(fields.relationships ?? {}) } }
}

export function createTask(fields = {}) {
  return createRecord({
    title: '', description: '', status: 'pendiente', startDate: '', dueDate: '',
    relationships: { responsibleIds: [], roleIds: [], dependencyIds: [], ...(fields.relationships ?? {}) },
    ...fields,
  })
}

export function createEmptyProject() {
  const now = new Date().toISOString()
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: null,
    project: {
      id: PROJECT_ID,
      code: 'TI3062-05',
      name: 'Proyecto Integrador de Seguridad en Infraestructura Cloud y Redes',
      course: 'TI3062 · Gestión de Seguridad de la Información',
      studentList: '05',
      solutionName: 'HydroSense Lite',
      createdAt: now,
      updatedAt: now,
      description: '',
      scope: '',
      objectives: [],
    },
    milestones: [],
    teamMembers: [],
    roles: [],
    tasks: [],
    problem: {
      context: '',
      actors: [],
      affectedProcesses: [],
      criticalNeeds: [],
      keyCharacteristics: [],
      functionalRequirements: [],
      nonFunctionalRequirements: [],
      dependencies: [],
      limitations: [],
    },
    cloud: {
      alternatives: [],
      comparisons: [],
      decision: { selectedAlternativeId: '', justification: '', functionalRequirementIds: [], nonFunctionalRequirementIds: [] },
    },
    nistControls: [],
    implementationLog: [],
    evidence: [],
    technicalTests: [],
    findings: [],
    ciaAnalysis: [],
    residualRisks: [],
    itGovernance: { assessments: [], notes: '' },
    improvementActions: [],
  }
}

const arrayPaths = [
  'milestones', 'teamMembers', 'roles', 'tasks', 'problem.actors', 'problem.affectedProcesses',
  'problem.criticalNeeds', 'problem.keyCharacteristics',
  'problem.functionalRequirements', 'problem.nonFunctionalRequirements',
  'problem.dependencies', 'problem.limitations', 'cloud.alternatives',
  'cloud.comparisons', 'nistControls', 'implementationLog', 'evidence',
  'technicalTests', 'findings', 'ciaAnalysis', 'residualRisks',
  'itGovernance.assessments', 'improvementActions',
]

function getPath(value, path) {
  return path.split('.').reduce((current, key) => current?.[key], value)
}

export function validateProject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'El archivo debe contener un objeto JSON.'
  if (value.schemaVersion !== PROJECT_SCHEMA_VERSION) return `Versión no compatible: se requiere schemaVersion ${PROJECT_SCHEMA_VERSION}.`
  if (!value.project || typeof value.project !== 'object' || value.project.id !== PROJECT_ID) return 'Falta la información general del proyecto TI3062-05.'
  for (const path of arrayPaths) {
    if (!Array.isArray(getPath(value, path))) return `La estructura del archivo no es válida: «${path}» debe ser una lista.`
    if (getPath(value, path).some((item) => !item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id)) {
      return `La estructura del archivo no es válida: cada registro de «${path}» debe tener un identificador único.`
    }
  }
  for (const path of ['problem', 'cloud', 'itGovernance']) {
    if (!value[path] || typeof value[path] !== 'object' || Array.isArray(value[path])) return `La estructura del archivo no es válida: falta «${path}».`
  }
  if (value.project.code !== 'TI3062-05' || value.project.solutionName !== 'HydroSense Lite' || value.project.studentList !== '05') return 'La información general no corresponde al proyecto TI3062-05.'
  const milestones = value.milestones
  const members = value.teamMembers
  const tasks = value.tasks
  const validDate = (date) => !date || (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date)
  for (const milestone of milestones) {
    if (!milestone.name && !milestone.title) continue
    if (!(milestone.name ?? milestone.title).trim()) return `El hito «${milestone.id}» debe tener nombre.`
    if (!validDate(milestone.startDate) || !validDate(milestone.endDate ?? milestone.dueDate)) return `Las fechas del hito «${milestone.id}» no son válidas.`
    if (milestone.startDate && (milestone.endDate ?? milestone.dueDate) && milestone.startDate > (milestone.endDate ?? milestone.dueDate)) return `La fecha de término del hito «${milestone.id}» debe ser posterior o igual a la de inicio.`
  }
  const memberIds = new Set(members.map((member) => member.id))
  const milestoneIds = new Set(milestones.map((milestone) => milestone.id))
  const taskIds = new Set(tasks.map((task) => task.id))
  const functionalRequirementIds = new Set((value.problem.functionalRequirements ?? []).map((item) => item.id))
  const nonFunctionalRequirementIds = new Set((value.problem.nonFunctionalRequirements ?? []).map((item) => item.id))
  for (const control of value.nistControls) {
    for (const field of ['functionalRequirementIds', 'nonFunctionalRequirementIds']) {
      if (control[field] !== undefined && (!Array.isArray(control[field]) || control[field].some((id) => typeof id !== 'string'))) return `Las relaciones de requerimientos del control «${control.id}» no son válidas.`
    }
    if (control.status && !NIST_CONTROL_STATUSES.includes(control.status)) return `El estado del control «${control.id}» no es válido.`
    if (control.technologyLayer && !NIST_LAYERS.includes(control.technologyLayer)) return `La capa tecnológica del control «${control.id}» no es válida.`
    if ((control.functionalRequirementIds ?? []).some((id) => !functionalRequirementIds.has(id))) return `El control «${control.id}» apunta a un requerimiento funcional inexistente.`
    if ((control.nonFunctionalRequirementIds ?? []).some((id) => !nonFunctionalRequirementIds.has(id))) return `El control «${control.id}» apunta a un requerimiento no funcional inexistente.`
  }
  for (const member of members) {
    if (!member.name) continue
    if (!member.name.trim()) return `El responsable «${member.id}» debe tener nombre.`
    if (member.role && !PLANNING_ROLES.includes(member.role)) return `El rol del responsable «${member.id}» no es válido.`
  }
  const edges = new Map()
  for (const task of tasks) {
    const hasPlanningFields = Boolean(task.status || task.milestoneId || task.responsibleId || task.role || task.startDate || task.endDate || task.dueDate || task.dependencyIds)
    if (!hasPlanningFields) continue
    if (!task.title?.trim() && !task.description?.trim()) return `La tarea «${task.id}» debe tener descripción.`
    if (!TASK_STATUSES.includes(task.status) && task.status !== 'en-progreso') return `El estado de la tarea «${task.id}» no es válido.`
    if (!validDate(task.startDate) || !validDate(task.endDate ?? task.dueDate)) return `Las fechas de la tarea «${task.id}» no son válidas.`
    if (task.startDate && (task.endDate ?? task.dueDate) && task.startDate > (task.endDate ?? task.dueDate)) return `La fecha de término de la tarea «${task.id}» debe ser posterior o igual a la de inicio.`
    if (task.milestoneId && !milestoneIds.has(task.milestoneId)) return `La tarea «${task.id}» apunta a un hito inexistente.`
    if (task.responsibleId && !memberIds.has(task.responsibleId)) return `La tarea «${task.id}» apunta a un responsable inexistente.`
    if (task.role && !PLANNING_ROLES.includes(task.role)) return `El rol de la tarea «${task.id}» no es válido.`
    const dependencies = task.dependencyIds ?? task.relationships?.dependencyIds ?? []
    if (!Array.isArray(dependencies) || dependencies.some((id) => !taskIds.has(id) || id === task.id)) return `Las dependencias de la tarea «${task.id}» no son válidas.`
    edges.set(task.id, dependencies)
  }
  const visiting = new Set(); const visited = new Set()
  const hasCycle = (id) => {
    if (visiting.has(id)) return true
    if (visited.has(id)) return false
    visiting.add(id)
    if ((edges.get(id) ?? []).some(hasCycle)) return true
    visiting.delete(id); visited.add(id); return false
  }
  if ([...edges.keys()].some(hasCycle)) return 'Las dependencias de tareas no pueden formar ciclos.'
  const serialized = new Set()
  for (const path of arrayPaths) {
    for (const item of getPath(value, path)) {
      if (serialized.has(item.id)) return `El identificador «${item.id}» está repetido; cada registro debe ser único.`
      serialized.add(item.id)
      if (item.relationships !== undefined && (!item.relationships || typeof item.relationships !== 'object' || Array.isArray(item.relationships))) return `Las relaciones del registro «${item.id}» no tienen un formato válido.`
      for (const [relation, ids] of Object.entries(item.relationships ?? {})) {
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) return `La relación «${relation}» del registro «${item.id}» debe contener identificadores.`
      }
    }
  }
  for (const path of arrayPaths) {
    for (const item of getPath(value, path)) {
      for (const [relation, ids] of Object.entries(item.relationships ?? {})) {
        if (ids.some((id) => !serialized.has(id))) return `La relación «${relation}» del registro «${item.id}» apunta a un identificador inexistente.`
      }
    }
  }
  return null
}

export function parseProjectJson(source) {
  let parsed
  try {
    parsed = JSON.parse(source)
  } catch {
    throw new Error('El JSON no es válido.')
  }
  const error = validateProject(parsed)
  if (error) throw new Error(error)
  const evidence = parsed.evidence.map((item) => {
    if (typeof item.data !== 'string') return item
    const match = /^data:([^;,]+);base64,([\s\S]*)$/.exec(item.data)
    if (!match) return item
    const bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0))
    return { ...item, data: new Blob([bytes], { type: match[1] }) }
  })
  return { ...parsed, evidence }
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

async function serializeEvidence(item) {
  const data = item.data
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return { ...item, data: `data:${data.type || item.mediaType || 'application/octet-stream'};base64,${toBase64(await data.arrayBuffer())}` }
  }
  if (data instanceof ArrayBuffer) {
    return { ...item, data: `data:${item.mediaType || 'application/octet-stream'};base64,${toBase64(data)}` }
  }
  if (ArrayBuffer.isView(data)) {
    return { ...item, data: `data:${item.mediaType || 'application/octet-stream'};base64,${toBase64(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))}` }
  }
  return item
}

export async function makeExportSnapshot(project) {
  const evidence = await Promise.all((project.evidence ?? []).map(serializeEvidence))
  return { ...project, evidence, exportedAt: new Date().toISOString() }
}

export function getDashboardMetrics(project) {
  const tasks = project.tasks ?? []
  const completed = tasks.filter((task) => task.status === 'completada').length
  const countStatus = (status) => tasks.filter((task) => task.status === status).length
  const tests = project.technicalTests ?? []
  return {
    progress: tasks.length ? Math.round((completed / tasks.length) * 100) : 0,
    taskCounts: {
      pendiente: countStatus('pendiente'),
      'en progreso': countStatus('en progreso') + countStatus('en-progreso'),
      bloqueada: countStatus('bloqueada'),
      completada: completed,
    },
    implementedControls: (project.nistControls ?? []).filter((control) => ['implementado', 'verificado'].includes(control.status)).length,
    passedTests: tests.filter((test) => test.status === 'aprobada').length,
    failedTests: tests.filter((test) => test.status === 'fallida').length,
    residualRisks: (project.residualRisks ?? []).length,
    pendingTasks: tasks.filter((task) => task.status === 'pendiente'),
    milestoneProgress: (project.milestones ?? []).map((milestone) => calculateMilestoneProgress(milestone, tasks)),
  }
}

export function calculateMilestoneProgress(milestone, tasks = []) {
  const linked = tasks.filter((task) => task.milestoneId === milestone.id)
  const completedTasks = linked.filter((task) => task.status === 'completada').length
  return { milestoneId: milestone.id, name: milestone.name ?? milestone.title ?? '', progress: linked.length ? Math.round(completedTasks / linked.length * 100) : 0, taskCount: linked.length, completedTasks }
}
