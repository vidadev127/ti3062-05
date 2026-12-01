import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { createRecord } from './data/projectModel.js'
import { upsertCloudAlternative } from './data/cloudModel.js'

const emptyCloud = () => ({
  alternatives: [],
  comparisons: [],
  decision: { selectedAlternativeId: '', justification: '', functionalRequirementIds: [], nonFunctionalRequirementIds: [] },
})

const fields = [
  { key: 'providerName', label: 'Nombre del proveedor', required: true },
  { key: 'serviceType', label: 'Tipo de servicio cloud', required: true },
  { key: 'relevantServices', label: 'Servicios relevantes y componentes equivalentes', multiline: true },
  { key: 'solutionCompatibility', label: 'Compatibilidad con la solución', multiline: true },
  { key: 'securityControls', label: 'Seguridad y controles disponibles', multiline: true },
  { key: 'availabilityRedundancy', label: 'Disponibilidad y redundancia', multiline: true },
  { key: 'monthlyCost', label: 'Costo mensual estimado', type: 'number' },
  { key: 'currency', label: 'Moneda', placeholder: 'Código, por ejemplo CLP o USD' },
  { key: 'calculatorUrl', label: 'URL de la calculadora oficial', type: 'url' },
  { key: 'estimateDate', label: 'Fecha de la estimación', type: 'date' },
  { key: 'estimateAssumptions', label: 'Supuestos de la estimación', multiline: true },
  { key: 'benefits', label: 'Beneficios', multiline: true },
  { key: 'limitations', label: 'Limitaciones', multiline: true },
  { key: 'risks', label: 'Riesgos', multiline: true },
]

const emptyAlternative = () => Object.fromEntries(fields.map(({ key }) => [key, '']))

export default function CloudModule({ project, onSave }) {
  const [cloud, setCloud] = useState(() => normalizeCloud(project.cloud))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { setCloud(normalizeCloud(project.cloud)); setMessage('') }, [project.cloud])
  const persisted = normalizeCloud(project.cloud)
  const changed = JSON.stringify(cloud) !== JSON.stringify(persisted)

  function change(next) { setCloud(next); setMessage('') }
  async function persist(nextCloud, successMessage = 'Cambios guardados.') {
    setSaving(true); setMessage('')
    try {
      const saved = await onSave(nextCloud)
      setCloud(normalizeCloud(saved.cloud))
      setMessage(successMessage)
      return true
    }
    catch (error) { setMessage(`No se pudieron guardar los cambios. ${error.message}`) }
    finally { setSaving(false) }
    return false
  }
  async function save() { await persist(cloud) }
  async function saveAlternative(alternative) {
    const nextCloud = upsertCloudAlternative(cloud, alternative)
    change(nextCloud)
    return persist(nextCloud, 'Alternativa guardada.')
  }

  function deleteAlternative(id) {
    const alternatives = cloud.alternatives.filter((item) => item.id !== id)
    const decision = cloud.decision.selectedAlternativeId === id
      ? { ...cloud.decision, selectedAlternativeId: '' }
      : cloud.decision
    change({ ...cloud, alternatives, decision })
  }

  const functionalRequirements = project.problem?.functionalRequirements ?? []
  const nonFunctionalRequirements = project.problem?.nonFunctionalRequirements ?? []
  const selected = cloud.alternatives.find((item) => item.id === cloud.decision.selectedAlternativeId)

  return <div className="cloud-module">
    <div className="cloud-toolbar"><span>{changed ? 'Cambios sin guardar' : 'Guardado'}</span><button className="btn btn-primary btn-sm" onClick={save} disabled={!changed || saving}><Save size={14} />{saving ? 'Guardando…' : 'Guardar cambios'}</button></div>

    <section className="panel cloud-section">
      <div className="cloud-heading"><h2>Alternativas cloud</h2><button className="btn btn-outline-secondary btn-sm cloud-add" onClick={() => change({ ...cloud, alternatives: [...cloud.alternatives, createRecord(emptyAlternative())] })}><Plus size={14} />Agregar alternativa</button></div>
      {cloud.alternatives.length === 0 ? <p className="empty-message">Sin alternativas registradas.</p> : <div className="cloud-alternatives">{cloud.alternatives.map((alternative) => <AlternativeEditor key={alternative.id} alternative={alternative} disabled={saving} onChange={saveAlternative} onDelete={() => deleteAlternative(alternative.id)} />)}</div>}
    </section>

    <section className="panel cloud-section">
      <h2>Comparación de alternativas</h2>
      {cloud.alternatives.length === 0 ? <p className="empty-message">Agrega alternativas para generar la comparación.</p> : <div className="cloud-table-wrap"><table className="table table-sm cloud-table"><thead><tr><th scope="col">Criterio</th>{cloud.alternatives.map((item) => <th scope="col" key={item.id}>{item.providerName || 'Proveedor sin nombre'}</th>)}</tr></thead><tbody>
        <tr><th scope="row">Tipo de servicio cloud</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.serviceType || '—'}</td>)}</tr>
        <tr><th scope="row">Servicios relevantes y componentes equivalentes</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.relevantServices || '—'}</td>)}</tr>
        <tr><th scope="row">Compatibilidad</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.solutionCompatibility || '—'}</td>)}</tr>
        <tr><th scope="row">Seguridad</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.securityControls || '—'}</td>)}</tr>
        <tr><th scope="row">Disponibilidad y redundancia</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.availabilityRedundancy || '—'}</td>)}</tr>
        <tr><th scope="row">Costo mensual estimado</th>{cloud.alternatives.map((item) => <td key={item.id}>{formatCost(item.monthlyCost, item.currency)}</td>)}</tr>
        <tr><th scope="row">Fuente y supuestos de la estimación</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.calculatorUrl && <a href={item.calculatorUrl} target="_blank" rel="noreferrer">Calculadora oficial</a>}{item.estimateDate && <div>Fecha: {item.estimateDate}</div>}{item.estimateAssumptions && <div>{item.estimateAssumptions}</div>}{!item.calculatorUrl && !item.estimateDate && !item.estimateAssumptions && '—'}</td>)}</tr>
        <tr><th scope="row">Beneficios</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.benefits || '—'}</td>)}</tr>
        <tr><th scope="row">Limitaciones</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.limitations || '—'}</td>)}</tr>
        <tr><th scope="row">Riesgos</th>{cloud.alternatives.map((item) => <td key={item.id}>{item.risks || '—'}</td>)}</tr>
      </tbody></table></div>}
    </section>

    <section className="panel cloud-section">
      <h2>Selección y justificación</h2>
      {cloud.alternatives.length === 0 ? <p className="empty-message">Registra alternativas para seleccionar un proveedor.</p> : <>
        <label className="cloud-field">Proveedor elegido<select className="form-select form-select-sm" value={cloud.decision.selectedAlternativeId} onChange={(event) => change({ ...cloud, decision: { ...cloud.decision, selectedAlternativeId: event.target.value } })}><option value="">Sin selección</option>{cloud.alternatives.map((item) => <option key={item.id} value={item.id}>{item.providerName || 'Proveedor sin nombre'}{item.serviceType ? ` · ${item.serviceType}` : ''}</option>)}</select></label>
        <label className="cloud-field">Justificación considerando requerimientos funcionales y no funcionales, seguridad y Gobierno TI<textarea className="form-control form-control-sm" rows={3} value={cloud.decision.justification} onChange={(event) => change({ ...cloud, decision: { ...cloud.decision, justification: event.target.value } })} /></label>
        <div className="cloud-requirement-groups">
          <RequirementLinks label="Requerimientos funcionales" records={functionalRequirements} selectedIds={cloud.decision.functionalRequirementIds} onChange={(ids) => change({ ...cloud, decision: { ...cloud.decision, functionalRequirementIds: ids } })} />
          <RequirementLinks label="Requerimientos no funcionales" records={nonFunctionalRequirements} selectedIds={cloud.decision.nonFunctionalRequirementIds} onChange={(ids) => change({ ...cloud, decision: { ...cloud.decision, nonFunctionalRequirementIds: ids } })} />
        </div>
        {selected && <p className="cloud-selected-summary">Selección actual: <strong>{selected.providerName || 'Proveedor sin nombre'}</strong></p>}
      </>}
    </section>
    {message && <div className={`cloud-message ${message.startsWith('No se') ? 'error' : ''}`} role="status">{message}</div>}
  </div>
}

function normalizeCloud(cloud = {}) {
  const base = emptyCloud()
  return {
    ...base,
    ...cloud,
    alternatives: cloud.alternatives ?? [],
    comparisons: cloud.comparisons ?? [],
    decision: { ...base.decision, ...(cloud.decision ?? {}) },
  }
}

function formatCost(amount, currency) {
  if (amount === '' || amount === null || amount === undefined) return '—'
  return `${amount}${currency ? ` ${currency}` : ''}`
}

function AlternativeEditor({ alternative, onChange, onDelete, disabled }) {
  const [editing, setEditing] = useState(() => !alternative.providerName && !alternative.serviceType)
  const [form, setForm] = useState(alternative)
  useEffect(() => { setForm(alternative) }, [alternative])
  function updateField(key, value) { setForm((current) => ({ ...current, [key]: value })) }
  async function commit(event) {
    event.preventDefault()
    if (!form.providerName.trim() || !form.serviceType.trim()) return
    const saved = await onChange({ ...form, monthlyCost: form.monthlyCost === '' ? '' : Number(form.monthlyCost) })
    if (saved) setEditing(false)
  }
  if (!editing) return <article className="cloud-alternative">
    <div className="cloud-alternative-title"><div><strong>{alternative.providerName || 'Alternativa sin nombre'}</strong><span>{alternative.serviceType || 'Tipo de servicio sin indicar'}</span></div><div className="cloud-actions"><button className="icon-button" aria-label={`Editar ${alternative.providerName || 'alternativa'}`} onClick={() => setEditing(true)}><Pencil size={14} /></button><button className="icon-button danger" aria-label={`Eliminar ${alternative.providerName || 'alternativa'}`} onClick={onDelete}><Trash2 size={14} /></button></div></div>
    <div className="cloud-alternative-details"><span>Costo: {formatCost(alternative.monthlyCost, alternative.currency)}</span><span>Fecha: {alternative.estimateDate || '—'}</span>{alternative.calculatorUrl && <a href={alternative.calculatorUrl} target="_blank" rel="noreferrer">Calculadora oficial</a>}</div>
  </article>
  return <form className="cloud-alternative-form" onSubmit={commit}>
    <div className="cloud-form-grid">{fields.map((field) => <label className={`cloud-field ${field.multiline ? 'wide' : ''}`} key={field.key}>{field.label}{field.multiline ? <textarea className="form-control form-control-sm" rows={2} value={form[field.key] ?? ''} onChange={(event) => updateField(field.key, event.target.value)} /> : <input className="form-control form-control-sm" type={field.type ?? 'text'} min={field.type === 'number' ? '0' : undefined} step={field.type === 'number' ? '0.01' : undefined} required={field.required} placeholder={field.placeholder} value={form[field.key] ?? ''} onChange={(event) => updateField(field.key, event.target.value)} />}</label>)}</div>
    <div className="cloud-form-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={disabled}><Check size={13} />Guardar alternativa</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={disabled} onClick={() => { setForm(alternative); setEditing(false) }}><X size={13} />Cancelar</button></div>
  </form>
}

function RequirementLinks({ label, records, selectedIds, onChange }) {
  return <fieldset className="cloud-requirement-list"><legend>{label}</legend>{records.length === 0 ? <p className="empty-message">Sin requerimientos registrados.</p> : records.map((record) => <label key={record.id} className="cloud-requirement"><input type="checkbox" checked={selectedIds.includes(record.id)} onChange={(event) => onChange(event.target.checked ? [...selectedIds, record.id] : selectedIds.filter((id) => id !== record.id))} /><span>{record.code || 'Sin código'}{record.title ? ` · ${record.title}` : ''}</span></label>)}</fieldset>
}
