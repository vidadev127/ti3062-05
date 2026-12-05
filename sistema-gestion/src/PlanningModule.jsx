import { useEffect, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { createRecord, PLANNING_ROLES, TASK_STATUSES } from './data/projectModel.js'

const blankMilestone = () => ({ name: '', description: '', startDate: '', endDate: '' })
const blankResponsible = () => ({ name: '', role: PLANNING_ROLES[0] })
const blankTask = () => ({ title: '', description: '', milestoneId: '', responsibleId: '', role: PLANNING_ROLES[0], startDate: '', endDate: '', dependencyIds: [], status: TASK_STATUSES[0] })

export default function PlanningModule({ project, onSave }) {
  const [milestones, setMilestones] = useState(project.milestones ?? [])
  const [teamMembers, setTeamMembers] = useState(project.teamMembers ?? [])
  const [tasks, setTasks] = useState(project.tasks ?? [])
  const [milestoneForm, setMilestoneForm] = useState(null)
  const [responsibleForm, setResponsibleForm] = useState(null)
  const [taskForm, setTaskForm] = useState(null)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { setMilestones(project.milestones ?? []); setTeamMembers(project.teamMembers ?? []); setTasks(project.tasks ?? []) }, [project.milestones, project.teamMembers, project.tasks])

  async function persist(next) {
    setSaving(true); setMessage('')
    try {
      const saved = await onSave({ milestones, teamMembers, tasks, ...next })
      setMilestones(saved.milestones); setTeamMembers(saved.teamMembers); setTasks(saved.tasks)
      setMessage('Guardado en este dispositivo.')
      return true
    } catch (error) { setMessage(error.message); return false }
    finally { setSaving(false) }
  }
  async function saveRecord(kind, form) {
    const keys = { milestone: ['milestones', milestones], responsible: ['teamMembers', teamMembers], task: ['tasks', tasks] }
    const [key, records] = keys[kind]
    const record = form.id ? { ...form } : createRecord(form)
    const nextRecords = form.id ? records.map((item) => item.id === form.id ? record : item) : [...records, record]
    if (await persist({ [key]: nextRecords })) {
      if (kind === 'milestone') setMilestoneForm(null)
      if (kind === 'responsible') setResponsibleForm(null)
      if (kind === 'task') setTaskForm(null)
    }
  }
  async function remove(kind, record) {
    const key = kind === 'milestone' ? 'milestones' : kind === 'responsible' ? 'teamMembers' : 'tasks'
    const records = kind === 'milestone' ? milestones : kind === 'responsible' ? teamMembers : tasks
    if (kind === 'milestone' && tasks.some((task) => task.milestoneId === record.id)) return setMessage('No se puede eliminar un hito asociado a tareas.')
    if (kind === 'responsible' && tasks.some((task) => task.responsibleId === record.id)) return setMessage('No se puede eliminar un responsable asignado a tareas.')
    if (kind === 'task' && tasks.some((task) => task.dependencyIds?.includes(record.id))) return setMessage('No se puede eliminar una tarea requerida como dependencia.')
    await persist({ [key]: records.filter((item) => item.id !== record.id) })
  }

  return <div className="planning-module">
    <section className="panel planning-section"><Heading title="Hitos" action="Agregar hito" onAdd={() => setMilestoneForm(blankMilestone())} />
      {!milestones.length && <p className="empty-message">Sin hitos registrados.</p>}
      {milestones.map((item) => <Record key={item.id} title={item.name ?? item.title} detail={`${item.startDate || 'Sin inicio'} – ${item.endDate ?? item.dueDate ?? 'Sin término'} · ${projectMetrics(project, item.id)}%`} description={item.description} onEdit={() => setMilestoneForm({ ...item, name: item.name ?? item.title ?? '', endDate: item.endDate ?? item.dueDate ?? '' })} onDelete={() => remove('milestone', item)} />)}
      {milestoneForm && <form className="planning-form" onSubmit={(event) => { event.preventDefault(); saveRecord('milestone', milestoneForm) }}><Field label="Nombre"><input required autoFocus className="form-control form-control-sm" value={milestoneForm.name} onChange={(e) => setMilestoneForm({ ...milestoneForm, name: e.target.value })} /></Field><Field label="Descripción"><textarea className="form-control form-control-sm" value={milestoneForm.description} onChange={(e) => setMilestoneForm({ ...milestoneForm, description: e.target.value })} /></Field><Dates value={milestoneForm} onChange={setMilestoneForm} /><FormActions saving={saving} onCancel={() => setMilestoneForm(null)} /></form>}
    </section>
    <section className="panel planning-section"><Heading title="Responsables" action="Agregar responsable" onAdd={() => setResponsibleForm(blankResponsible())} />
      {!teamMembers.length && <p className="empty-message">Sin responsables registrados.</p>}
      {teamMembers.map((item) => <Record key={item.id} title={item.name} detail={item.role ?? 'Sin rol'} onEdit={() => setResponsibleForm({ ...item })} onDelete={() => remove('responsible', item)} />)}
      {responsibleForm && <form className="planning-form inline-form" onSubmit={(event) => { event.preventDefault(); saveRecord('responsible', responsibleForm) }}><Field label="Nombre"><input required autoFocus className="form-control form-control-sm" value={responsibleForm.name} onChange={(e) => setResponsibleForm({ ...responsibleForm, name: e.target.value })} /></Field><Field label="Rol"><select className="form-select form-select-sm" value={responsibleForm.role} onChange={(e) => setResponsibleForm({ ...responsibleForm, role: e.target.value })}>{PLANNING_ROLES.map((role) => <option key={role}>{role}</option>)}</select></Field><FormActions saving={saving} onCancel={() => setResponsibleForm(null)} /></form>}
    </section>
    <section className="panel planning-section"><Heading title="Tareas" action="Agregar tarea" onAdd={() => setTaskForm(blankTask())} />
      {tasks.length ? <div className="planning-table-wrap"><table className="table table-sm planning-table"><thead><tr><th>Identificador</th><th>Tarea</th><th>Hito</th><th>Responsable / rol</th><th>Fechas</th><th>Dependencias</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{tasks.map((item) => <tr key={item.id}><td>{item.code ?? item.id.slice(0, 8)}</td><td>{item.description || item.title}</td><td>{milestones.find((m) => m.id === item.milestoneId)?.name ?? '—'}</td><td>{teamMembers.find((m) => m.id === item.responsibleId)?.name ?? '—'}<small>{item.role}</small></td><td>{item.startDate || '—'}<small>{item.endDate ?? item.dueDate ?? '—'}</small></td><td>{(item.dependencyIds ?? []).map((id) => tasks.find((task) => task.id === id)?.title ?? id).join(', ') || '—'}</td><td><span className={`status-pill status-${slug(item.status)}`}>{item.status}</span></td><td><Actions onEdit={() => setTaskForm({ ...item, dependencyIds: item.dependencyIds ?? [] })} onDelete={() => remove('task', item)} /></td></tr>)}</tbody></table></div> : <p className="empty-message">Sin tareas registradas.</p>}
      {taskForm && <form className="planning-form" onSubmit={(event) => { event.preventDefault(); saveRecord('task', taskForm) }}><div className="planning-form-grid"><Field label="Identificador"><input className="form-control form-control-sm" value={taskForm.code ?? ''} onChange={(e) => setTaskForm({ ...taskForm, code: e.target.value })} placeholder="Opcional" /></Field><Field label="Descripción"><input required autoFocus className="form-control form-control-sm" value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} /></Field><Field label="Hito"><select className="form-select form-select-sm" value={taskForm.milestoneId} onChange={(e) => setTaskForm({ ...taskForm, milestoneId: e.target.value })}><option value="">Sin hito</option>{milestones.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.title}</option>)}</select></Field><Field label="Responsable"><select className="form-select form-select-sm" value={taskForm.responsibleId} onChange={(e) => setTaskForm({ ...taskForm, responsibleId: e.target.value })}><option value="">Sin asignar</option>{teamMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field><Field label="Rol"><select className="form-select form-select-sm" value={taskForm.role} onChange={(e) => setTaskForm({ ...taskForm, role: e.target.value })}>{PLANNING_ROLES.map((role) => <option key={role}>{role}</option>)}</select></Field><Field label="Estado"><select className="form-select form-select-sm" value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></Field><Dates value={taskForm} onChange={setTaskForm} /><Field label="Dependencias"><select multiple className="form-select form-select-sm" value={taskForm.dependencyIds} onChange={(e) => setTaskForm({ ...taskForm, dependencyIds: [...e.target.selectedOptions].map((option) => option.value) })}>{tasks.filter((task) => task.id !== taskForm.id).map((task) => <option key={task.id} value={task.id}>{task.description || task.title}</option>)}</select></Field></div><FormActions saving={saving} onCancel={() => setTaskForm(null)} /></form>}
    </section>
    <section className="panel planning-section"><h2>Cronograma</h2>{tasks.length ? <div className="schedule-list">{tasks.map((task) => <div className="schedule-row" key={task.id}><span>{task.description || task.title}</span><div className="schedule-track"><i className={`schedule-bar status-${slug(task.status)}`} style={barStyle(task, tasks)} /></div><small>{task.startDate || '—'} → {task.endDate ?? task.dueDate ?? '—'}</small></div>)}</div> : <p className="empty-message">Agrega tareas con fechas para visualizar el cronograma.</p>}</section>
    {message && <div className={`planning-message ${message.includes('No se puede') || message.includes('debe') || message.includes('no es') || message.includes('ciclos') ? 'error' : ''}`} role="status">{message}</div>}
  </div>
}

function projectMetrics(project, id) { const linked = (project.tasks ?? []).filter((task) => task.milestoneId === id); return linked.length ? Math.round(linked.filter((task) => task.status === 'completada').length / linked.length * 100) : 0 }
function barStyle(task, tasks) { const dates = tasks.flatMap((item) => [item.startDate, item.endDate ?? item.dueDate]).filter(Boolean).sort(); if (!task.startDate || !(task.endDate ?? task.dueDate) || !dates.length) return { left: '0%', width: '0%' }; const min = Date.parse(`${dates[0]}T00:00:00Z`); const max = Date.parse(`${dates.at(-1)}T00:00:00Z`); const span = Math.max(max - min, 86400000); const start = Date.parse(`${task.startDate}T00:00:00Z`); const end = Date.parse(`${task.endDate ?? task.dueDate}T00:00:00Z`); return { left: `${(start - min) / span * 100}%`, width: `${Math.max((end - start) / span * 100, 1)}%` } }
function slug(value = '') { return value.replaceAll(' ', '-') }
function Heading({ title, action, onAdd }) { return <div className="planning-heading"><h2>{title}</h2><button className="btn btn-outline-secondary btn-sm" onClick={onAdd}><Plus size={14} />{action}</button></div> }
function Record({ title, detail, description, onEdit, onDelete }) { return <div className="planning-record"><div><strong>{title || 'Sin nombre'}</strong><small>{detail}</small>{description && <p>{description}</p>}</div><Actions onEdit={onEdit} onDelete={onDelete} /></div> }
function Actions({ onEdit, onDelete }) { return <div className="planning-actions"><button type="button" className="icon-button" aria-label="Editar" onClick={onEdit}><Pencil size={14} /></button><button type="button" className="icon-button danger" aria-label="Eliminar" onClick={onDelete}><Trash2 size={14} /></button></div> }
function Field({ label, children }) { return <label className="planning-field">{label}{children}</label> }
function Dates({ value, onChange }) { return <><Field label="Inicio"><input type="date" className="form-control form-control-sm" value={value.startDate} onChange={(e) => onChange({ ...value, startDate: e.target.value })} /></Field><Field label="Término"><input type="date" className="form-control form-control-sm" value={value.endDate ?? value.dueDate ?? ''} onChange={(e) => onChange({ ...value, endDate: e.target.value })} /></Field></> }
function FormActions({ saving, onCancel }) { return <div className="planning-form-actions"><button className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button><button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCancel}><X size={13} />Cancelar</button></div> }
