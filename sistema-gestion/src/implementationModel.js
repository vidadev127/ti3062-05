import { createRecord, PLANNING_ROLES } from './data/projectModel.js'

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024
const MAX_LIBRARY_BYTES = 20 * 1024 * 1024
const signatures = {
  'image/png': { prefix: [137, 80, 78, 71, 13, 10, 26, 10], extension: /\.png$/i },
  'image/jpeg': { prefix: [255, 216, 255], extension: /\.jpe?g$/i },
  'application/pdf': { prefix: [37, 80, 68, 70, 45], extension: /\.pdf$/i },
}
export const attachmentTypes = Object.keys(signatures).join(',')
const clean = (text) => typeof text === 'string' ? text.trim() : ''
const arr = (value) => Array.isArray(value) ? value : []
const validDay = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(date + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

export function safeEvidenceLocation(value) {
  const text = clean(value)
  if (!text) return ''
  if (/^evidencias\/[\w./ -]+$/i.test(text) && text.split('/').every((part) => Boolean(part) && part !== '..' && part !== '.')) return text
  try {
    const url = new URL(text)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) return url.href
  } catch { /* no URL */ }
  throw new Error('Usa un enlace HTTPS sin parámetros ni fragmentos, o una ruta dentro de evidencias/. No incluyas tokens privados.')
}

export async function inspectEvidenceFile(file) {
  const config = signatures[file.type]
  if (!config || !config.extension.test(file.name ?? '') || file.size < config.prefix.length || file.size > MAX_EVIDENCE_BYTES) {
    throw new Error('Adjunta una captura PNG/JPG o un PDF de hasta 5 MB.')
  }
  const header = new Uint8Array(await file.slice(0, config.prefix.length).arrayBuffer())
  if (!config.prefix.every((byte, i) => header[i] === byte)) throw new Error('El contenido no coincide con el tipo de archivo indicado.')
  return { data: file.slice(0, file.size, file.type), mediaType: file.type, fileName: file.name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-140) }
}

function validateRelations(project, relationships, mapping) {
  const out = { ...relationships }
  for (const [field, key] of Object.entries(mapping)) {
    const ids = [...new Set(arr(relationships?.[field]))]
    const valid = new Set(arr(project[key]).map((record) => record.id))
    if (ids.some((id) => !valid.has(id))) throw new Error('Hay un vínculo que ya no existe. Selecciónalo nuevamente.')
    out[field] = ids
  }
  return out
}

function limit(value, title, max, required = false) {
  const text = clean(value)
  if (required && !text) throw new Error('Completa ' + title + '.')
  if (text.length > max) throw new Error(title + ' admite hasta ' + max + ' caracteres.')
  return text
}

export function formatImplementation(project, form) {
  const date = clean(form.date), time = clean(form.time)
  if (!validDay(date)) throw new Error('Selecciona una fecha válida.')
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Selecciona una hora válida.')
  if (!PLANNING_ROLES.includes(form.role)) throw new Error('Selecciona el rol que realizó la actividad.')
  const relationships = validateRelations(project, form.relationships, { responsibleIds: 'teamMembers', taskIds: 'tasks', controlIds: 'nistControls', evidenceIds: 'evidence' })
  if (relationships.responsibleIds.length !== 1) throw new Error('Selecciona un responsable de la planificación.')
  return createRecord({
    ...(form.id ? { id: form.id, createdAt: form.createdAt } : {}),
    date, time, role: form.role,
    title: limit(form.title, 'la actividad', 140, true),
    description: limit(form.description, 'la descripción', 1400, true),
    component: limit(form.component, 'el componente', 100, true),
    procedure: limit(form.procedure, 'el procedimiento', 2000),
    result: limit(form.result, 'el resultado', 1400, true),
    relationships,
  })
}

export async function formatEvidence(project, form, file) {
  const url = safeEvidenceLocation(form.url)
  const relationships = validateRelations(project, form.relationships, { taskIds: 'tasks', controlIds: 'nistControls' })
  if (!relationships.taskIds.length && !relationships.controlIds.length) throw new Error('Vincula la evidencia a una tarea o a un control NIST.')
  const attachment = file ? await inspectEvidenceFile(file) : {
    data: form.data ?? null,
    mediaType: form.mediaType ?? '',
    fileName: form.fileName ?? '',
  }
  if (!attachment.data && !url) throw new Error('Adjunta un archivo o indica dónde está la evidencia.')
  const currentSize = arr(project.evidence).filter((item) => item.id !== form.id).reduce((sum, item) => {
    const bytes = item.data?.size ?? item.data?.byteLength ?? 0
    return sum + bytes
  }, 0)
  if (file && currentSize + file.size > MAX_LIBRARY_BYTES) throw new Error('Los adjuntos superan 20 MB. Usa un enlace HTTPS o una ruta de evidencia.')
  return createRecord({
    ...(form.id ? { id: form.id, createdAt: form.createdAt } : {}),
    title: limit(form.title, 'el título', 140, true),
    description: limit(form.description, 'la descripción', 1400, true),
    ...attachment, url, relationships,
  })
}

export function isRecordReferenced(project, id) {
  function visit(node) {
    if (!node || typeof node !== 'object' || node.id === id) return false
    if (Object.values(node.relationships ?? {}).some((ids) => arr(ids).includes(id))) return true
    if (node.evidenceId === id || arr(node.evidenceIds).includes(id) || node.implementationId === id || arr(node.implementationIds).includes(id)) return true
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'data' && key !== 'relationships' && visit(value)) return true
    }
    return false
  }
  return visit(project)
}
