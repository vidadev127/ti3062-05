import { useEffect, useRef, useState } from 'react'
import { PLANNING_ROLES } from './data/projectModel.js'
import { attachmentTypes, formatEvidence, formatImplementation, inspectEvidenceFile, isRecordReferenced, safeEvidenceLocation } from './implementationModel.js'
import './implementation.css'

const blankLog = () => ({ date: '', time: '', role: '', title: '', description: '', component: '', procedure: '', result: '', relationships: {} })
const blankEvidence = () => ({ title: '', description: '', url: '', relationships: {} })
const titleOf = (record) => [record?.code, record?.title ?? record?.name].filter(Boolean).join(' · ') || 'Sin título'
const orderLog = (a, b) => ((b.date ?? '') + (b.time ?? '')).localeCompare((a.date ?? '') + (a.time ?? ''))
const fieldNames = { date: 'Fecha', time: 'Hora', component: 'Componente', role: 'Rol' }

export default function ImplementationModule({ project, onSave }) {
  const [editor, setEditor] = useState(null)
  const [file, setFile] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [date, setDate] = useState('')
  const [control, setControl] = useState('')
  const heading = useRef(null)
  const editorOpen = Boolean(editor)
  const { implementationLog = [], evidence = [], teamMembers = [], tasks = [], nistControls = [] } = project
  const begin = (type, record) => {
    setFile(null)
    setNotice(null)
    setEditor({ type, form: { ...(type === 'log' ? blankLog() : blankEvidence()), ...record } })
  }
  const resetEditor = () => { setEditor(null); setFile(null) }
  useEffect(() => { if (editorOpen) heading.current?.focus() }, [editorOpen])
  const update = (key, value) => setEditor((state) => ({ ...state, form: { ...state.form, [key]: value } }))
  const relation = (key, ids) => setEditor((state) => ({ ...state, form: { ...state.form, relationships: { ...state.form.relationships, [key]: ids } } }))
  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setNotice(null)
    try {
      const { type, form } = editor
      const list = type === 'log' ? implementationLog : evidence
      const next = type === 'log' ? formatImplementation(project, form) : await formatEvidence(project, form, file)
      const records = form.id ? list.map((item) => item.id === form.id ? next : item) : [...list, next]
      await onSave({ implementationLog: type === 'log' ? records : implementationLog, evidence: type === 'evidence' ? records : evidence })
      resetEditor()
      setNotice({ ok: true, text: 'Guardado en este dispositivo.' })
    } catch (error) { setNotice({ ok: false, text: error.message }) }
    finally { setBusy(false) }
  }
  async function remove(type, item) {
    setNotice(null)
    if (isRecordReferenced(project, item.id)) {
      setNotice({ ok: false, text: 'No se puede eliminar: otro registro utiliza este elemento. Quita primero el vínculo.' })
      return
    }
    if (!window.confirm('¿Eliminar «' + titleOf(item) + '»?')) return
    setBusy(true)
    try {
      await onSave({
        implementationLog: type === 'log' ? implementationLog.filter((value) => value.id !== item.id) : implementationLog,
        evidence: type === 'evidence' ? evidence.filter((value) => value.id !== item.id) : evidence,
      })
      if (editor?.form.id === item.id) resetEditor()
      setNotice({ ok: true, text: 'Registro eliminado.' })
    } catch (error) { setNotice({ ok: false, text: error.message }) }
    finally { setBusy(false) }
  }
  async function downloadEvidence(item) {
    try {
      const format = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }[item.data.type]
      const attachment = await inspectEvidenceFile(new File([item.data], item.fileName || 'evidencia.' + format, { type: item.data.type }))
      download(attachment)
    } catch (error) { setNotice({ ok: false, text: error.message }) }
  }
  const visible = [...implementationLog].sort(orderLog).filter((item) => {
    const text = [item.title, item.description, item.component, item.result].join(' ').toLocaleLowerCase('es')
    return (!query.trim() || text.includes(query.trim().toLocaleLowerCase('es'))) && (!date || item.date === date) &&
      (!control || item.relationships?.controlIds?.includes(control))
  })
  const links = (item, key, collection) => (item.relationships?.[key] ?? []).map((id) => collection.find((record) => record.id === id)).filter(Boolean)
  const relationLabels = (item, key, collection) => links(item, key, collection).map(titleOf).join(', ') || 'Sin vínculo'
  const form = editor?.form
  const error = notice && !notice.ok
  return <div className="implementation-module">
    <section className="panel imp-heading"><div><h2>Bitácora de implementación</h2><p>Registra cambios ya realizados y las evidencias que los respaldan.</p></div><button type="button" className="btn btn-primary btn-sm" onClick={() => begin('log')} disabled={busy}>Registrar actividad</button></section>
    {editor && <form className="panel imp-editor" onSubmit={save}>
      <h2 tabIndex={-1} ref={heading}>{form.id ? 'Editar' : 'Nueva'} {editor.type === 'log' ? 'actividad' : 'evidencia'}</h2>
      <p className="imp-explain">No incluyas contraseñas, tokens, claves privadas ni secretos de MFA. Revisa y oculta los datos sensibles antes de adjuntar una captura.</p>
      <fieldset className="imp-form-fields" disabled={busy}>
        <Field label={editor.type === 'log' ? 'Actividad' : 'Título'} required><input className="form-control" required maxLength={140} value={form.title} onChange={(e) => update('title', e.target.value)} /></Field>
        {editor.type === 'log' && <>
          <Field label="Fecha" required><input className="form-control" required type="date" value={form.date} onChange={(e) => update('date', e.target.value)} /></Field>
          <Field label="Hora"><input className="form-control" type="time" value={form.time} onChange={(e) => update('time', e.target.value)} /></Field>
          <Field label="Componente" required><input className="form-control" required maxLength={100} value={form.component} onChange={(e) => update('component', e.target.value)} placeholder="Ej. web-05" /></Field>
          <Field label="Responsable" required><select className="form-select" required value={form.relationships.responsibleIds?.[0] ?? ''} onChange={(e) => relation('responsibleIds', e.target.value ? [e.target.value] : [])}><option value="">Selecciona un responsable</option>{teamMembers.map((item) => <option key={item.id} value={item.id}>{titleOf(item)}</option>)}</select>{!teamMembers.length && <small>Agrega un responsable en Gestión y planificación.</small>}</Field>
          <Field label="Rol" required><select className="form-select" required value={form.role} onChange={(e) => update('role', e.target.value)}><option value="">Selecciona un rol</option>{PLANNING_ROLES.map((role) => <option key={role}>{role}</option>)}</select></Field>
        </>}
        <Field label="Descripción" required wide><textarea className="form-control" required rows={2} maxLength={1400} value={form.description} onChange={(e) => update('description', e.target.value)} /></Field>
        {editor.type === 'log' ? <>
          <Field label="Procedimiento realizado" wide><textarea className="form-control" rows={2} maxLength={2000} value={form.procedure} onChange={(e) => update('procedure', e.target.value)} /></Field>
          <Field label="Resultado observado" required wide><textarea className="form-control" required rows={2} maxLength={1400} value={form.result} onChange={(e) => update('result', e.target.value)} /></Field>
        </> : <>
          <Field label="Adjunto PNG, JPG o PDF (hasta 5 MB)"><input className="form-control" type="file" accept={attachmentTypes} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {form.data && <span className="imp-preserved">Actual: {form.fileName || 'archivo adjunto'} <button className="btn btn-outline-secondary btn-sm" type="button" onClick={() => setEditor((state) => ({ ...state, form: { ...state.form, data: null, mediaType: '', fileName: '' } }))}>Quitar adjunto</button></span>}
          </Field>
          <Field label="Enlace HTTPS o ruta dentro de evidencias/"><input className="form-control" maxLength={400} value={form.url} onChange={(e) => update('url', e.target.value)} placeholder="evidencias/implementacion/captura.png" /></Field>
        </>}
        <Picker label="Tareas asociadas" items={tasks} ids={form.relationships.taskIds} onChange={(ids) => relation('taskIds', ids)} />
        <Picker label="Controles NIST asociados" items={nistControls} ids={form.relationships.controlIds} onChange={(ids) => relation('controlIds', ids)} />
        {editor.type === 'log' && <Picker label="Evidencias asociadas" items={evidence} ids={form.relationships.evidenceIds} onChange={(ids) => relation('evidenceIds', ids)} />}
      </fieldset>
      {error && <p className="imp-error" role="alert">{notice.text}</p>}
      <div className="imp-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={resetEditor}>Cancelar</button></div>
    </form>}
    {notice && !editor && <p className={error ? 'imp-error' : 'imp-notice'} role={error ? 'alert' : 'status'}>{notice.text}</p>}
    <section className="panel imp-content">
      <h2>Actividades registradas <small>({implementationLog.length})</small></h2>
      <div className="imp-filters">
        <Field label="Buscar"><input type="search" className="form-control form-control-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Actividad, componente…" /></Field>
        <Field label="Fecha"><input type="date" className="form-control form-control-sm" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Control NIST"><select className="form-select form-select-sm" value={control} onChange={(e) => setControl(e.target.value)}><option value="">Todos</option>{nistControls.map((item) => <option key={item.id} value={item.id}>{titleOf(item)}</option>)}</select></Field>
      </div>
      {!visible.length && <p className="imp-explain">{implementationLog.length ? 'No hay actividades para este filtro.' : 'Aún no hay actividades registradas.'}</p>}
      <div className="imp-list">{visible.map((item) => <article className="imp-item" key={item.id}>
        <div className="imp-row"><div><strong>{titleOf(item)}</strong><small>{[item.date, item.time, item.component].filter(Boolean).join(' · ')}</small></div><Actions disabled={busy} onEdit={() => begin('log', item)} onDelete={() => remove('log', item)} label={titleOf(item)} /></div>
        <details><summary>Ver detalle</summary><dl>
          {Object.entries(fieldNames).filter(([key]) => item[key]).map(([key, label]) => <Pair key={key} label={label} value={item[key]} />)}
          <Pair label="Responsable" value={relationLabels(item, 'responsibleIds', teamMembers)} />
          <Pair label="Descripción" value={item.description} /><Pair label="Procedimiento" value={item.procedure} /><Pair label="Resultado" value={item.result} />
          <Pair label="Tareas" value={relationLabels(item, 'taskIds', tasks)} /><Pair label="Controles NIST" value={relationLabels(item, 'controlIds', nistControls)} />
          <Pair label="Evidencias" value={relationLabels(item, 'evidenceIds', evidence)} />
        </dl></details>
      </article>)}</div>
    </section>
    <section className="panel imp-content">
      <div className="imp-row"><h2>Biblioteca de evidencias <small>({evidence.length})</small></h2><button type="button" className="btn btn-primary btn-sm" onClick={() => begin('evidence')} disabled={busy}>Agregar evidencia</button></div>
      {!evidence.length && <p className="imp-explain">No hay evidencias. Puedes adjuntar capturas o registrar la ruta de archivos del repositorio.</p>}
      <div className="imp-list">{evidence.map((item) => <article className="imp-item" key={item.id}>
        <div className="imp-row"><div><strong>{titleOf(item)}</strong><small>{item.fileName || (item.url ? 'Referencia externa' : 'Sin archivo')}</small></div><Actions disabled={busy} onEdit={() => begin('evidence', item)} onDelete={() => remove('evidence', item)} label={titleOf(item)} /></div>
        <p>{item.description}</p>
        <p className="imp-links">Tareas: {relationLabels(item, 'taskIds', tasks)} · Controles: {relationLabels(item, 'controlIds', nistControls)}</p>
        {item.url && <EvidenceLocation url={item.url} />}
        {item.data instanceof Blob && /^(image\/(png|jpeg)|application\/pdf)$/.test(item.data.type) && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => downloadEvidence(item)}>Descargar adjunto</button>}
      </article>)}</div>
    </section>
  </div>
}

function EvidenceLocation({ url }) {
  try {
    const safe = safeEvidenceLocation(url)
    return <p className="imp-location">{safe}</p>
  } catch { return <p className="imp-explain">Referencia no válida. Edítala para corregirla.</p> }
}
function download(item) {
  const url = URL.createObjectURL(item.data)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = (item.fileName || 'evidencia').replace(/[^\p{L}\p{N}._ -]/gu, '_')
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function Field({ label, children, required, wide }) { return <label className={'imp-field' + (wide ? ' imp-wide' : '')}><span>{label}{required && ' *'}</span>{children}</label> }
function Picker({ label, items, ids = [], onChange }) {
  return <fieldset className="imp-picker"><legend>{label}</legend>
    {!items.length && <p className="imp-explain">Sin registros disponibles.</p>}
    <div>{items.map((item) => <label key={item.id}><input type="checkbox" checked={ids.includes(item.id)} onChange={(e) => onChange(e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />{titleOf(item)}</label>)}</div>
  </fieldset>
}
function Actions({ onEdit, onDelete, disabled, label }) {
  return <div className="imp-actions"><button className="btn btn-outline-secondary btn-sm" type="button" aria-label={'Editar ' + label} disabled={disabled} onClick={onEdit}>Editar</button><button className="btn btn-outline-danger btn-sm" type="button" aria-label={'Eliminar ' + label} disabled={disabled} onClick={onDelete}>Eliminar</button></div>
}
function Pair({ label, value }) { return value ? <div><dt>{label}</dt><dd>{value}</dd></div> : null }
