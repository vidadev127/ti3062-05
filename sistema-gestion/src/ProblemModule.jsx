import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { createProblemEntry, nextRequirementCode, problemCompletionIssues, problemLists } from './data/problemModule.js'

const emptyProblem = () => ({ context: '', actors: [], affectedProcesses: [], criticalNeeds: [], keyCharacteristics: [], functionalRequirements: [], nonFunctionalRequirements: [], dependencies: [], limitations: [] })

export default function ProblemModule({ project, onSave }) {
  const [draft, setDraft] = useState(() => ({ ...emptyProblem(), ...(project.problem ?? {}) }))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { setDraft({ ...emptyProblem(), ...(project.problem ?? {}) }); setMessage('') }, [project.problem])
  const changed = JSON.stringify(draft) !== JSON.stringify({ ...emptyProblem(), ...(project.problem ?? {}) })
  const issues = problemCompletionIssues(draft)

  function update(key, records) { setDraft((current) => ({ ...current, [key]: records })); setMessage('') }
  async function save() {
    setSaving(true); setMessage('')
    try { await onSave(draft); setMessage('Cambios guardados.') }
    catch (error) { setMessage(`No se pudieron guardar los cambios. ${error.message}`) }
    finally { setSaving(false) }
  }

  return <div className="problem-module">
    <div className="problem-toolbar"><span>{changed ? 'Cambios sin guardar' : 'Guardado'}</span><button className="btn btn-primary btn-sm" onClick={save} disabled={!changed || saving}><Save size={14} />{saving ? 'Guardando…' : 'Guardar cambios'}</button></div>
    <section className="panel problem-section"><h2>Contexto del problema</h2><textarea className="form-control problem-textarea" value={draft.context} onChange={(event) => { setDraft((current) => ({ ...current, context: event.target.value })); setMessage('') }} aria-label="Contexto del problema" /></section>
    {problemLists.map((section) => <RecordSection key={section.key} section={section} records={draft[section.key] ?? []} onChange={(records) => update(section.key, records)} />)}
    <RecordSection section={{ key: 'functionalRequirements', label: 'Requerimientos funcionales', title: 'Requerimiento funcional', detail: 'Descripción', codePrefix: 'RF' }} records={draft.functionalRequirements ?? []} onChange={(records) => update('functionalRequirements', records)} />
    <RecordSection section={{ key: 'nonFunctionalRequirements', label: 'Requerimientos no funcionales', title: 'Requerimiento no funcional', detail: 'Descripción', codePrefix: 'RNF', categories: ['seguridad', 'disponibilidad', 'rendimiento', 'otro'] }} records={draft.nonFunctionalRequirements ?? []} onChange={(records) => update('nonFunctionalRequirements', records)} />
    {issues.length > 0 && <section className="problem-guidance" aria-label="Criterios de completitud"><span>Para completar este apartado:</span><ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></section>}
    {message && <div className={`problem-message ${message.startsWith('No se') ? 'error' : ''}`} role="status">{message}</div>}
  </div>
}

function RecordSection({ section, records, onChange }) {
  const [form, setForm] = useState(null)
  const maxReached = section.maximum && records.length >= section.maximum
  function begin(record = null) { setForm(record ? { ...record } : { id: null, code: section.codePrefix ? nextRequirementCode(records, section.codePrefix) : '', title: '', detail: '', category: section.categories?.[0] ?? '' }) }
  function submit(event) {
    event.preventDefault()
    const title = (form.title ?? form.name ?? '').trim()
    const detail = (form.detail ?? form.description ?? '').trim()
    if (!title || (section.codePrefix && !detail)) return
    const record = form.id ? { ...form, title, detail } : createProblemEntry({ title, detail, ...(section.codePrefix ? { code: form.code } : {}), ...(section.categories ? { category: form.category } : {}) })
    onChange(form.id ? records.map((item) => item.id === form.id ? record : item) : [...records, record])
    setForm(null)
  }
  return <section className="panel problem-section">
    <div className="problem-section-heading"><h2>{section.label}</h2><span>{records.length}{section.maximum ? ' / 5' : ''}</span></div>
    {records.length ? <ul className="problem-records">{records.map((record) => <li key={record.id}>
      <div className="problem-record-copy"><strong>{section.codePrefix ? `${record.code} · ` : ''}{record.title ?? record.name}</strong>{record.category && <span className="problem-category">{record.category}</span>}{(record.detail ?? record.description) && <p>{record.detail ?? record.description}</p>}</div>
      <div className="problem-record-actions"><button type="button" className="icon-button" aria-label={`Editar ${record.title ?? record.name}`} onClick={() => begin(record)}><Pencil size={14} /></button><button type="button" className="icon-button danger" aria-label={`Eliminar ${record.title ?? record.name}`} onClick={() => onChange(records.filter((item) => item.id !== record.id))}><Trash2 size={14} /></button></div>
    </li>)}</ul> : <p className="empty-message">Sin registros.</p>}
    {form ? <form className="problem-record-form" onSubmit={submit}>
      {section.codePrefix && <div className="problem-code">{form.code}</div>}
      {section.categories && <label className="problem-field">Categoría<select className="form-select form-select-sm" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{section.categories.map((category) => <option key={category} value={category}>{category[0].toUpperCase() + category.slice(1)}</option>)}</select></label>}
      <label className="problem-field">{section.title}<input className="form-control form-control-sm" value={form.title ?? form.name ?? ''} onChange={(event) => setForm({ ...form, title: event.target.value })} autoFocus /></label>
      <label className="problem-field">{section.detail}<textarea className="form-control form-control-sm" rows={2} value={form.detail ?? form.description ?? ''} onChange={(event) => setForm({ ...form, detail: event.target.value })} /></label>
      <div className="problem-form-actions"><button type="submit" className="btn btn-primary btn-sm"><Check size={13} />Guardar registro</button><button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setForm(null)}><X size={13} />Cancelar</button></div>
    </form> : <button className="btn btn-outline-secondary btn-sm problem-add" disabled={Boolean(maxReached)} onClick={() => begin()}><Plus size={14} />Agregar registro</button>}
  </section>
}
