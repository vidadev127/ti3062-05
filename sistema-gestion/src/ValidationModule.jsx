import { useId, useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  buildValidationRecord, CIA_DIMENSIONS, deletionBlocker, FINDING_TYPES, GOVERNANCE_DOMAINS,
  linkedOptions, REQUIRED_TESTS, replaceValidationRecords, TEST_STATUSES, validationDraft,
  validationProblem, validationProgress, validationRecords, VALIDATION_TESTS,
} from './validationModel.js'
import './validationModule.css'

const relations = {
  requirementIds: 'Requerimientos RF/RNF',
  controlIds: 'Controles NIST',
  testIds: 'Pruebas relacionadas',
  evidenceIds: 'Evidencias de la bitácora',
}
const field = (key, label, type = 'text', options = undefined) => ({ key, label, type, options })
const titleField = field('title', 'Título')
const impact = field('impact', 'Impacto', 'textarea')

const sections = [
  {
    key: 'technicalTests', label: 'Pruebas técnicas', singular: 'prueba',
    hint: 'P1 a P4 son obligatorias; P5 a P8 complementan la verificación. Para cerrar una prueba, registra lo que realmente ocurrió y enlaza la evidencia.',
    fields: [
      field('code', 'Código', 'select', Object.entries(VALIDATION_TESTS).map(([code, title]) => [code, code + ' · ' + title])),
      titleField, field('status', 'Estado', 'select', TEST_STATUSES), field('date', 'Fecha de ejecución', 'date'),
      field('objective', 'Objetivo', 'textarea'), field('command', 'Acción o comando ejecutado', 'textarea'),
      field('expectedResult', 'Resultado esperado', 'textarea'), field('actualResult', 'Resultado obtenido', 'textarea'),
    ],
    links: ['controlIds', 'evidenceIds', 'requirementIds'],
  },
  {
    key: 'findings', label: 'Hallazgos', singular: 'hallazgo',
    hint: 'Contrasta el resultado observado con el RF/RNF y el control NIST. Para una prueba fallida, enlaza también la corrección o mejora.',
    fields: [
      titleField, field('classification', 'Clasificación', 'select', FINDING_TYPES),
      field('description', 'Observación y contraste', 'textarea'), impact,
      field('correction', 'Corrección o mejora', 'textarea'),
    ],
    links: ['requirementIds', 'controlIds', 'testIds', 'evidenceIds'],
  },
  {
    key: 'ciaAnalysis', label: 'Análisis CIA', singular: 'análisis CIA',
    hint: 'Explica cómo protegen los controles cada dimensión: confidencialidad, integridad y disponibilidad.',
    fields: [titleField, field('dimension', 'Dimensión', 'select', CIA_DIMENSIONS), field('description', 'Análisis', 'textarea'), impact],
    links: ['controlIds', 'evidenceIds'],
  },
  {
    key: 'residualRisks', label: 'Riesgos residuales', singular: 'riesgo',
    hint: 'La pauta pide al menos tres riesgos residuales con impacto. Describe qué podría ocurrir pese a los controles aplicados.',
    fields: [titleField, field('description', 'Riesgo que permanece', 'textarea'), impact, field('mitigation', 'Tratamiento o mitigación', 'textarea')],
    links: ['requirementIds', 'controlIds'],
  },
  {
    key: 'assessments', label: 'Gobierno TI', singular: 'evaluación',
    hint: 'Registra cómo el caso se alinea con identidad, acceso, monitoreo, continuidad y respaldo.',
    fields: [titleField, field('domain', 'Ámbito', 'select', GOVERNANCE_DOMAINS), field('detail', 'Análisis de coherencia', 'textarea')],
    links: ['controlIds', 'evidenceIds'],
  },
  {
    key: 'improvementActions', label: 'Mejoras', singular: 'mejora',
    hint: 'La pauta pide al menos tres acciones de mejora. Explica qué harías, con qué control NIST y qué impacto esperas.',
    fields: [titleField, field('description', 'Acción de mejora', 'textarea'), field('impact', 'Impacto esperado', 'textarea')],
    links: ['controlIds', 'evidenceIds'],
  },
]

const option = (item) => Array.isArray(item) ? item : [item, item]
const recordLabel = (record) => record
  ? [record.code, record.title || record.name || record.fileName].filter(Boolean).join(' · ') || record.id
  : 'Registro no disponible'

function initialValue(section, existing = {}) {
  return {
    ...Object.fromEntries(section.fields.map(({ key }) => [key, key === 'status' ? 'pendiente' : ''])),
    ...existing,
    relationships: { ...existing.relationships },
  }
}

export default function ValidationModule({ project, onSave }) {
  const [selected, setSelected] = useState(sections[0].key)
  const [form, setForm] = useState(null)
  const [notes, setNotes] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const section = sections.find((item) => item.key === selected)
  const rows = validationRecords(project, selected)
  const options = linkedOptions(project)
  const progress = validationProgress(project)
  const notesValue = notes ?? project.itGovernance?.notes ?? ''
  const hasUnsavedNotes = notesValue !== (project.itGovernance?.notes ?? '')

  function switchSection(key) {
    if (key === selected || saving) return
    if ((form || hasUnsavedNotes) && !window.confirm('¿Cambiar de sección y descartar los cambios sin guardar?')) return
    setSelected(key); setForm(null); setNotes(null); setNotice(null)
  }

  async function persist(next) {
    setSaving(true); setNotice(null)
    try {
      await onSave(next)
      setNotice({ text: 'Guardado en este dispositivo.', failed: false })
      return true
    } catch (error) {
      setNotice({ text: error?.message || 'No se pudo guardar.', failed: true })
      return false
    } finally { setSaving(false) }
  }

  async function saveRecord(event) {
    event.preventDefault()
    const record = buildValidationRecord(form)
    const problem = validationProblem(project, selected, record)
    if (problem) { setNotice({ text: problem, failed: true }); return }
    const next = form.id ? rows.map((item) => item.id === form.id ? record : item) : [...rows, record]
    if (await persist(replaceValidationRecords(project, selected, next))) setForm(null)
  }

  async function deleteRecord(record) {
    const blocker = deletionBlocker(project, record.id)
    if (blocker) {
      setNotice({ text: `No se puede eliminar: «${blocker}» usa este registro. Quita primero el vínculo.`, failed: true })
      return
    }
    if (!window.confirm(`¿Eliminar «${recordLabel(record)}»?`)) return
    await persist(replaceValidationRecords(project, selected, rows.filter((item) => item.id !== record.id)))
  }

  async function saveNotes(event) {
    event.preventDefault()
    const next = validationDraft(project)
    next.itGovernance = { ...next.itGovernance, notes: notesValue.trim() }
    if (await persist(next)) setNotes(null)
  }

  function openForm(row, buttonEvent) {
    setNotice(null)
    setForm(initialValue(section, row))
    // Keyboard and mobile users should not need to scroll past the readiness panel.
    if (buttonEvent?.currentTarget) window.setTimeout(() => document.getElementById('validation-editor')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0)
  }

  return <div className="validation-module">
    <section className="panel validation-panel" aria-labelledby="validation-readiness">
      <div className="validation-section-head">
        <div><h2 id="validation-readiness">Avance para la defensa</h2><p>Indicadores de los registros guardados; no equivalen a una calificación.</p></div>
      </div>
      <ul className="validation-metrics" aria-label="Resumen de validación">
        <li><strong>{progress.tests.length}/4</strong><span>Pruebas obligatorias documentadas</span></li>
        <li><strong>{progress.dimensions.length}/3</strong><span>Dimensiones CIA</span></li>
        <li><strong>{progress.risks}/3</strong><span>Riesgos con impacto</span></li>
        <li><strong>{progress.improvements}/3</strong><span>Mejoras con control NIST</span></li>
        <li><strong>{progress.governance.length}/5</strong><span>Ámbitos de Gobierno TI</span></li>
      </ul>
      {progress.unaddressedFailures.length > 0 && <p className="validation-alert" role="status">
        Falta vincular un hallazgo con su corrección o mejora para: {progress.unaddressedFailures.map((test) => test.code || test.title).join(', ')}.
      </p>}
    </section>

    <nav className="validation-tabs" aria-label="Secciones de validación">
      {sections.map(({ key, label }) => <button type="button" key={key} className="btn btn-sm" aria-pressed={selected === key}
        disabled={saving} onClick={() => switchSection(key)}>{label}</button>)}
    </nav>

    <section className="panel validation-panel" aria-labelledby="validation-section-title">
      <div className="validation-section-head">
        <div><h2 id="validation-section-title">{section.label}</h2><p>{section.hint}</p></div>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || Boolean(form)} onClick={(event) => openForm(undefined, event)}>
          <Plus size={16} aria-hidden="true" /> Agregar {section.singular}
        </button>
      </div>

      {selected === 'technicalTests' && <ul className="validation-required" aria-label="Pruebas obligatorias">
        {REQUIRED_TESTS.map((code) => {
          const existing = rows.find((row) => row.code === code)
          return <li key={code}>
            <div><strong>{code}</strong> · {VALIDATION_TESTS[code]}</div>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={saving || Boolean(form)}
              onClick={(event) => openForm(existing ?? { code, title: VALIDATION_TESTS[code] }, event)}>
              {progress.tests.includes(code) ? 'Documentada' : existing ? 'Incompleta' : 'Sin registro'} · {existing ? 'Editar' : 'Agregar'}
            </button>
          </li>
        })}
      </ul>}

      {rows.length === 0 ? <p className="validation-empty">Todavía no hay registros de esta sección.</p> :
        <ul className="validation-records">{rows.map((row) => <li key={row.id}>
          <details>
            <summary>{recordLabel(row)}{row.status && <span className="validation-badge">{row.status}</span>}</summary>
            <dl>
              {section.fields.filter(({ key }) => key !== 'title' && key !== 'code').map(({ key, label }) => {
                const value = row[key]
                return <div key={key}><dt>{label}</dt><dd>{value || 'Sin registrar'}</dd></div>
              })}
              {section.links.map((key) => <div key={key}><dt>{relations[key]}</dt><dd>
                {(row.relationships?.[key] ?? []).map((id) => recordLabel(options[key].find((item) => item.id === id))).join(', ') || 'Sin vínculo'}
              </dd></div>)}
            </dl>
          </details>
          <div className="validation-actions">
            <button type="button" className="btn btn-sm btn-outline-secondary" aria-label={`Editar ${recordLabel(row)}`}
              disabled={saving || Boolean(form)} onClick={(event) => openForm(row, event)}><Pencil size={15} aria-hidden="true" /> Editar</button>
            <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Eliminar ${recordLabel(row)}`}
              disabled={saving || Boolean(form)} onClick={() => deleteRecord(row)}><Trash2 size={15} aria-hidden="true" /> Eliminar</button>
          </div>
        </li>)}</ul>}
    </section>

    {form && <ValidationForm section={section} form={form} setForm={setForm} options={options} saving={saving}
      notice={notice} onSave={saveRecord} onCancel={() => { setForm(null); setNotice(null) }} />}

    {selected === 'assessments' && <form className="panel validation-panel" onSubmit={saveNotes}>
      <label className="validation-field"><strong>Conclusión de Gobierno TI</strong>
        <textarea className="form-control" rows={3} value={notesValue} disabled={saving || Boolean(form)}
          onChange={(event) => setNotes(event.target.value)} /></label>
      <button className="btn btn-primary btn-sm mt-2" disabled={saving || Boolean(form) || !hasUnsavedNotes} type="submit">Guardar conclusión</button>
    </form>}
    {!form && notice && <Notice {...notice} />}
  </div>
}

function Notice({ text, failed }) {
  return <p role={failed ? 'alert' : 'status'} className={failed ? 'validation-alert' : 'validation-success'}>{text}</p>
}

function ValidationForm({ section, form, setForm, options, saving, notice, onSave, onCancel }) {
  const prefix = useId()
  function change(key, value) {
    setForm((prev) => ({
      ...prev, [key]: value,
      ...(key === 'code' && (!prev.title || prev.title === VALIDATION_TESTS[prev.code]) ? { title: VALIDATION_TESTS[value] || '' } : {}),
    }))
  }
  function toggle(key, id, checked) {
    setForm((prev) => {
      const ids = prev.relationships?.[key] ?? []
      return { ...prev, relationships: { ...prev.relationships, [key]: checked ? [...new Set([...ids, id])] : ids.filter((item) => item !== id) } }
    })
  }
  return <form className="panel validation-panel validation-editor" id="validation-editor" onSubmit={onSave}>
    <div className="validation-section-head">
      <h2>{form.id ? 'Editar' : 'Agregar'} {section.singular}</h2>
      <button type="button" className="btn btn-sm btn-outline-secondary" aria-label="Cerrar formulario" disabled={saving} onClick={onCancel}><X size={16} aria-hidden="true" /></button>
    </div>
    <fieldset className="validation-form" disabled={saving}>
      {section.fields.map(({ key, label, type, options: values }) => {
        const id = prefix + key
        return <div key={key} className={`validation-field ${type === 'textarea' ? 'validation-wide' : ''}`}>
          <label htmlFor={id}>{label}</label>
          {type === 'select' ? <select id={id} className="form-select" value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)} required>
            <option value="">Selecciona una opción</option>
            {values.map((item) => { const [value, text] = option(item); return <option key={value} value={value}>{text}</option> })}
          </select> : type === 'textarea' ?
            <textarea className="form-control" id={id} rows={3} value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)} /> :
            <input className="form-control" id={id} type={type} value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)} required={key === 'title'} />}
        </div>
      })}
      {section.links.map((key) => <fieldset className="validation-link-group" key={key}>
        <legend>{relations[key]}</legend>
        {options[key].length ? <div className="validation-link-list">{options[key].map((item) => <label key={item.id}>
          <input type="checkbox" checked={(form.relationships?.[key] ?? []).includes(item.id)}
            onChange={(event) => toggle(key, item.id, event.target.checked)} /> {recordLabel(item)}
        </label>)}</div> : <p>{key === 'evidenceIds' ? 'Primero incorpora la captura en la bitácora.' : 'No hay registros disponibles para vincular.'}</p>}
      </fieldset>)}
    </fieldset>
    {notice && <Notice {...notice} />}
    <div className="validation-actions mt-3">
      <button type="submit" className="btn btn-primary btn-sm" disabled={saving}><Check size={15} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar registro'}</button>
      <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCancel} disabled={saving}>Cancelar</button>
    </div>
  </form>
}
