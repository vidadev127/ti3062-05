import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { createRecord, NIST_CONTROL_STATUSES, NIST_LAYERS } from './data/projectModel.js'

const blankControl = () => ({ code: '', name: '', description: '', risk: '', selectionJustification: '', applicationPoint: '', technologyLayer: NIST_LAYERS[0], functionalRequirementIds: [], nonFunctionalRequirementIds: [], implementationMeasure: '', status: NIST_CONTROL_STATUSES[0] })

export default function NistModule({ project, onSave }) {
  const [controls, setControls] = useState(project.nistControls ?? [])
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { setControls(project.nistControls ?? []); setMessage('') }, [project.nistControls])

  async function persist(nextControls) {
    setSaving(true); setMessage('')
    try { const saved = await onSave(nextControls); setControls(saved.nistControls); setMessage('Guardado en este dispositivo.'); return true }
    catch (error) { setMessage(error.message); return false }
    finally { setSaving(false) }
  }
  async function submit(event) {
    event.preventDefault()
    const record = form.id ? { ...form } : createRecord(form)
    const next = form.id ? controls.map((item) => item.id === form.id ? record : item) : [...controls, record]
    if (await persist(next)) setForm(null)
  }
  async function remove(control) {
    if (await persist(controls.filter((item) => item.id !== control.id))) setForm(null)
  }
  const functional = project.problem?.functionalRequirements ?? []
  const nonFunctional = project.problem?.nonFunctionalRequirements ?? []
  return <div className="nist-module">
    <section className="panel nist-toolbar"><div><strong>Controles NIST SP 800-53 Rev. 5</strong><span>{controls.length} registrados · {controls.filter((item) => item.status === 'implementado').length} implementados</span></div><button className="btn btn-primary btn-sm" onClick={() => setForm(blankControl())}><Plus size={14} />Agregar control</button></section>
    <section className="panel nist-section">{controls.length ? <div className="nist-table-wrap"><table className="table table-sm nist-table"><thead><tr><th>Código</th><th>Control</th><th>Capa</th><th>Requerimientos</th><th>Medida de implementación</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{controls.map((control) => <tr key={control.id}><td className="nist-code">{control.code || '—'}</td><td><div className="nist-control-copy"><strong>{control.name || 'Sin nombre'}</strong><span>{control.description || 'Sin descripción'}</span><small>{control.risk ? `Riesgo: ${control.risk}` : 'Riesgo no especificado'}</small></div></td><td>{control.technologyLayer || '—'}<small className="nist-application">{control.applicationPoint || ''}</small></td><td><div className="nist-requirements">{requirementLabels(control, functional, nonFunctional)}</div></td><td>{control.implementationMeasure || '—'}</td><td><span className={`nist-status nist-status-${slug(control.status)}`}>{control.status || 'pendiente'}</span></td><td><div className="nist-actions"><button type="button" className="icon-button" aria-label={`Editar ${control.code || 'control'}`} onClick={() => setForm({ ...blankControl(), ...control })}><Pencil size={14} /></button><button type="button" className="icon-button danger" aria-label={`Eliminar ${control.code || 'control'}`} onClick={() => remove(control)}><Trash2 size={14} /></button></div></td></tr>)}</tbody></table></div> : <p className="empty-message">Sin controles NIST registrados.</p>}</section>
    {form && <ControlForm form={form} setForm={setForm} functional={functional} nonFunctional={nonFunctional} saving={saving} onSubmit={submit} onCancel={() => setForm(null)} />}
    {message && <div className={`nist-message ${message.includes('no es') || message.includes('inexistente') || message.includes('válida') ? 'error' : ''}`} role="status">{message}</div>}
  </div>
}

function ControlForm({ form, setForm, functional, nonFunctional, saving, onSubmit, onCancel }) {
  const update = (key, value) => setForm({ ...form, [key]: value })
  return <form className="panel nist-form" onSubmit={onSubmit}><div className="nist-form-heading"><h2>{form.id ? 'Editar control' : 'Nuevo control'}</h2><button type="button" className="icon-button" aria-label="Cerrar formulario" onClick={onCancel}><X size={16} /></button></div><div className="nist-form-grid"><Field label="Código oficial NIST" required><input required autoFocus className="form-control form-control-sm" value={form.code} onChange={(e) => update('code', e.target.value)} placeholder="Por ejemplo AC-2" /></Field><Field label="Nombre" required><input required className="form-control form-control-sm" value={form.name} onChange={(e) => update('name', e.target.value)} /></Field><Field label="Capa tecnológica"><select className="form-select form-select-sm" value={form.technologyLayer} onChange={(e) => update('technologyLayer', e.target.value)}>{NIST_LAYERS.map((layer) => <option key={layer}>{layer}</option>)}</select></Field><Field label="Punto de aplicación"><input className="form-control form-control-sm" value={form.applicationPoint} onChange={(e) => update('applicationPoint', e.target.value)} /></Field><Field label="Descripción" wide><textarea className="form-control form-control-sm" rows={2} value={form.description} onChange={(e) => update('description', e.target.value)} /></Field><Field label="Riesgo que mitiga"><textarea className="form-control form-control-sm" rows={2} value={form.risk} onChange={(e) => update('risk', e.target.value)} /></Field><Field label="Justificación de selección"><textarea className="form-control form-control-sm" rows={2} value={form.selectionJustification} onChange={(e) => update('selectionJustification', e.target.value)} /></Field><Field label="Medida concreta de implementación" wide><textarea className="form-control form-control-sm" rows={2} value={form.implementationMeasure} onChange={(e) => update('implementationMeasure', e.target.value)} /></Field><Field label="Estado"><select className="form-select form-select-sm" value={form.status} onChange={(e) => update('status', e.target.value)}>{NIST_CONTROL_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></Field><RequirementPicker label="Requerimientos funcionales asociados" records={functional} selected={form.functionalRequirementIds} onChange={(value) => update('functionalRequirementIds', value)} /><RequirementPicker label="Requerimientos no funcionales asociados" records={nonFunctional} selected={form.nonFunctionalRequirementIds} onChange={(value) => update('nonFunctionalRequirementIds', value)} /></div><div className="nist-form-actions"><button className="btn btn-primary btn-sm" disabled={saving}><Check size={13} />{saving ? 'Guardando…' : 'Guardar control'}</button><button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCancel}><X size={13} />Cancelar</button></div></form>
}

function RequirementPicker({ label, records, selected, onChange }) { return <fieldset className="nist-requirement-picker"><legend>{label}</legend>{records.length ? records.map((record) => <label key={record.id}><input type="checkbox" checked={selected.includes(record.id)} onChange={(event) => onChange(event.target.checked ? [...selected, record.id] : selected.filter((id) => id !== record.id))} /><span>{record.code ? `${record.code} · ` : ''}{record.title ?? record.name ?? 'Sin título'}</span></label>) : <small>Sin registros disponibles.</small>}</fieldset> }
function requirementLabels(control, functional, nonFunctional) { const selected = [...(control.functionalRequirementIds ?? []), ...(control.nonFunctionalRequirementIds ?? [])]; return selected.length ? selected.map((id) => { const record = [...functional, ...nonFunctional].find((item) => item.id === id); return record?.code ?? id.slice(0, 8) }).join(', ') : 'Sin asociaciones' }
function slug(value = '') { return value.replaceAll(' ', '-').replaceAll('ó', 'o').replaceAll('í', 'i') }
function Field({ label, children, required, wide }) { return <label className={`nist-field ${wide ? 'wide' : ''}`}>{label}{required && <span className="required-mark">*</span>}{children}</label> }
