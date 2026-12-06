import { createEmptyProject, PROJECT_ID, validateProject } from './projectModel.js'

const DATABASE_NAME = 'ti3062-05-project'
const DATABASE_VERSION = 1
const STORE_NAME = 'projects'

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('Este navegador no permite almacenamiento IndexedDB.'))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: 'project.id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir la base de datos local.'))
  })
}

async function readProject(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(PROJECT_ID)
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => reject(request.error ?? new Error('No se pudo leer el proyecto.'))
  })
}

export async function loadProject() {
  const db = await openDatabase()
  try {
    const stored = await readProject(db)
    if (stored) return stored
    const initial = createEmptyProject()
    await writeProject(db, initial)
    return initial
  } finally {
    db.close()
  }
}

function writeProject(db, project) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(project)
    transaction.oncomplete = () => resolve(project)
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar el proyecto.'))
  })
}

export async function replaceProject(project) {
  const error = validateProject(project)
  if (error) throw new Error(error)
  const db = await openDatabase()
  try {
    const replacement = { ...project, project: { ...project.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, replacement)
    return replacement
  } finally {
    db.close()
  }
}

export async function saveProject(project) {
  const error = validateProject(project)
  if (error) throw new Error(error)
  const db = await openDatabase()
  try {
    const saved = { ...project, project: { ...project.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, saved)
    return saved
  } finally {
    db.close()
  }
}

export async function saveProblemDraft(problem) {
  if (!problem || typeof problem !== 'object' || Array.isArray(problem)) {
    throw new Error('La problemática debe tener una estructura válida.')
  }
  const db = await openDatabase()
  try {
    const defaults = createEmptyProject()
    const current = await readProject(db) ?? defaults
    const complete = {
      ...defaults,
      ...current,
      project: { ...defaults.project, ...(current.project ?? {}) },
      problem: { ...defaults.problem, ...(current.problem ?? {}), ...problem },
      cloud: { ...defaults.cloud, ...(current.cloud ?? {}) },
      itGovernance: { ...defaults.itGovernance, ...(current.itGovernance ?? {}) },
    }
    const error = validateProject(complete)
    if (error) throw new Error(error)
    const saved = { ...complete, project: { ...complete.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, saved)
    return saved
  } finally {
    db.close()
  }
}

export async function saveCloudDraft(cloud) {
  if (!cloud || typeof cloud !== 'object' || Array.isArray(cloud)) {
    throw new Error('El análisis cloud debe tener una estructura válida.')
  }
  const db = await openDatabase()
  try {
    const defaults = createEmptyProject()
    const current = await readProject(db) ?? defaults
    const complete = {
      ...defaults,
      ...current,
      project: { ...defaults.project, ...(current.project ?? {}) },
      problem: { ...defaults.problem, ...(current.problem ?? {}) },
      cloud: {
        ...defaults.cloud,
        ...(current.cloud ?? {}),
        ...cloud,
        decision: { ...defaults.cloud.decision, ...(current.cloud?.decision ?? {}), ...(cloud.decision ?? {}) },
      },
      itGovernance: { ...defaults.itGovernance, ...(current.itGovernance ?? {}) },
    }
    const error = validateProject(complete)
    if (error) throw new Error(error)
    const saved = { ...complete, project: { ...complete.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, saved)
    return saved
  } finally {
    db.close()
  }
}

export async function savePlanningDraft(planning) {
  if (!planning || typeof planning !== 'object' || !Array.isArray(planning.milestones) || !Array.isArray(planning.teamMembers) || !Array.isArray(planning.tasks)) {
    throw new Error('Los datos de planificación deben contener listas válidas de hitos, responsables y tareas.')
  }
  const db = await openDatabase()
  try {
    const defaults = createEmptyProject()
    const current = await readProject(db) ?? defaults
    const complete = { ...defaults, ...current, ...planning,
      project: { ...defaults.project, ...(current.project ?? {}) },
      problem: { ...defaults.problem, ...(current.problem ?? {}) },
      cloud: { ...defaults.cloud, ...(current.cloud ?? {}) },
      itGovernance: { ...defaults.itGovernance, ...(current.itGovernance ?? {}) },
    }
    const error = validateProject(complete)
    if (error) throw new Error(error)
    const saved = { ...complete, project: { ...complete.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, saved)
    return saved
  } finally {
    db.close()
  }
}

export async function saveNistDraft(nistControls) {
  if (!Array.isArray(nistControls)) throw new Error('Los controles NIST deben ser una lista válida.')
  const db = await openDatabase()
  try {
    const defaults = createEmptyProject()
    const current = await readProject(db) ?? defaults
    const complete = {
      ...defaults,
      ...current,
      nistControls,
      project: { ...defaults.project, ...(current.project ?? {}) },
      problem: { ...defaults.problem, ...(current.problem ?? {}) },
      cloud: { ...defaults.cloud, ...(current.cloud ?? {}) },
      itGovernance: { ...defaults.itGovernance, ...(current.itGovernance ?? {}) },
    }
    const error = validateProject(complete)
    if (error) throw new Error(error)
    const saved = { ...complete, project: { ...complete.project, updatedAt: new Date().toISOString() } }
    await writeProject(db, saved)
    return saved
  } finally {
    db.close()
  }
}
