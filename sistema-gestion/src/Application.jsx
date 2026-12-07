import { useEffect, useRef, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import {
  Activity, ArrowDownToLine, ArrowUpFromLine, BookOpenCheck, CheckCircle2,
  ChevronLeft, ClipboardList, Cloud, FileText, LayoutDashboard, Menu,
  ShieldCheck, X,
} from 'lucide-react'
import { getDashboardMetrics, makeExportSnapshot, parseProjectJson } from './data/projectModel.js'
import { loadProject, replaceProject, saveCloudDraft, saveNistDraft, savePlanningDraft, saveProblemDraft, saveImplementationDraft, saveValidationDraft, saveReportMetadata } from './data/projectStore.js'
import ProblemModule from './ProblemModule.jsx'
import CloudModule from './CloudModule.jsx'
import PlanningModule from './PlanningModule.jsx'
import NistModule from './NistModule.jsx'
import ImplementationModule from './ImplementationModule.jsx'
import ValidationModule from './ValidationModule.jsx'
import ReportModule from './ReportModule.jsx'

const modules = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/gestion-planificacion', label: 'Gestión y planificación', icon: ClipboardList },
  { path: '/problematica-requerimientos', label: 'Problemática y requerimientos', icon: BookOpenCheck },
  { path: '/analisis-cloud-multicloud', label: 'Análisis cloud y multicloud', icon: Cloud },
  { path: '/controles-nist', label: 'Controles NIST', icon: ShieldCheck },
  { path: '/bitacora-implementacion', label: 'Bitácora de implementación', icon: Activity },
  { path: '/validacion-cierre', label: 'Validación y cierre', icon: CheckCircle2 },
  { path: '/documento-tecnico', label: 'Documento técnico', icon: FileText },
]

function App() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [project, setProject] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef(null)
  const location = useLocation()
  const current = modules.find((item) => item.path === location.pathname) ?? modules[0]

  useEffect(() => {
    loadProject().then(setProject).catch((reason) => setError(reason.message))
  }, [])

  async function handleImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const parsed = parseProjectJson(await file.text())
      if (!window.confirm('La importación reemplazará todos los datos locales de TI3062-05. ¿Deseas continuar?')) return
      const restored = await replaceProject(parsed)
      setProject(restored)
      setError('')
      setNotice('Proyecto importado correctamente.')
    } catch (reason) {
      setError(`No se importó el archivo. ${reason.message}`)
      setNotice('')
    }
  }

  async function handleExport() {
    if (!project) return
    const snapshot = await makeExportSnapshot(project)
    const file = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'proyecto-05.json'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setError('')
    setNotice('Exportación descargada.')
  }

  async function handleProblemSave(problem) {
    const saved = await saveProblemDraft(problem)
    setProject(saved)
    setError('')
    return saved
  }

  async function handleCloudSave(cloud) {
    const saved = await saveCloudDraft(cloud)
    setProject(saved)
    setError('')
    return saved
  }

  async function handlePlanningSave(planning) {
    const saved = await savePlanningDraft(planning)
    setProject(saved)
    setError('')
    return saved
  }

  async function handleNistSave(nistControls) {
    const saved = await saveNistDraft(nistControls)
    setProject(saved)
    setError('')
    return saved
  }

  async function handleImplementationSave(draft) {
    const saved = await saveImplementationDraft(draft)
    setProject(saved)
    setError('')
    return saved
  }

  async function handleValidationSave(draft) {
    const saved = await saveValidationDraft(draft)
    setProject(saved)
    setError('')
    return saved
  }

  async function handleReportSave(metadata) {
    const saved = await saveReportMetadata(metadata)
    setProject(saved)
    setError('')
    return saved
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {mobileOpen && <button className="mobile-scrim" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="brand-block">
          <div className="brand-mark"><ShieldCheck size={20} /></div>
          <div className="brand-copy"><strong>TI3062-05</strong><span>Gestión de seguridad</span></div>
          <button className="icon-button mobile-close" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <nav className="module-nav" aria-label="Módulos del proyecto">
          {modules.map(({ path, label, icon: Icon }) => <NavLink key={path} to={path} end={path === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} onClick={() => setMobileOpen(false)} title={collapsed ? label : undefined}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
          </NavLink>)}
        </nav>
        <div className="sidebar-footer"><Activity size={16} /><span>HydroSense Lite</span></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button desktop-toggle" aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'} onClick={() => setCollapsed(!collapsed)}><ChevronLeft size={18} className={collapsed ? 'rotate' : ''} /></button>
            <button className="icon-button mobile-toggle" aria-label="Abrir menú" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
            <div className="breadcrumb"><span>Proyecto</span><span className="breadcrumb-divider">/</span><strong>{current.label}</strong></div>
          </div>
          <div className="global-actions">
            <input ref={fileInput} className="visually-hidden" type="file" accept="application/json,.json" onChange={handleImport} aria-label="Seleccionar archivo JSON" />
            <button className="btn btn-outline-secondary btn-sm action-button" onClick={() => fileInput.current?.click()}><ArrowUpFromLine size={14} /><span>Importar JSON</span></button>
            <button className="btn btn-primary btn-sm action-button" onClick={handleExport} disabled={!project}><ArrowDownToLine size={14} /><span>Exportar JSON</span></button>
          </div>
        </header>
        {(notice || error) && <div className={`notice ${error ? 'notice-error' : ''}`} role={error ? 'alert' : 'status'}>{error || notice}<button type="button" aria-label="Cerrar aviso" onClick={() => { setNotice(''); setError('') }}>×</button></div>}
        <section className="page-content">
          <h1 className="page-title">{current.label}</h1>
          {error && !project ? <div className="panel loading">No se pudo abrir el almacenamiento local.</div> : !project ? <div className="panel loading">Cargando proyecto…</div> : <Routes>
            <Route path="/" element={<Dashboard project={project} />} />
            <Route path="/gestion-planificacion" element={<PlanningModule project={project} onSave={handlePlanningSave} />} />
            <Route path="/controles-nist" element={<NistModule project={project} onSave={handleNistSave} />} />
            <Route path="/problematica-requerimientos" element={<ProblemModule project={project} onSave={handleProblemSave} />} />
            <Route path="/analisis-cloud-multicloud" element={<CloudModule project={project} onSave={handleCloudSave} />} />
            <Route path="/bitacora-implementacion" element={<ImplementationModule project={project} onSave={handleImplementationSave} />} />
            <Route path="/validacion-cierre" element={<ValidationModule project={project} onSave={handleValidationSave} />} />
            <Route path="/documento-tecnico" element={<ReportModule project={project} onSave={handleReportSave} />} />
            <Route path="*" element={<Dashboard project={project} />} />
          </Routes>}
        </section>
      </main>
    </div>
  )
}

function Dashboard({ project }) {
  const metrics = getDashboardMetrics(project)
  const states = [
    ['Pendientes', metrics.taskCounts.pendiente],
    ['En progreso', metrics.taskCounts['en progreso']],
    ['Bloqueadas', metrics.taskCounts.bloqueada],
    ['Completadas', metrics.taskCounts.completada],
  ]
  return <div className="dashboard-content">
    <section className="metric-grid" aria-label="Indicadores del proyecto">
      <Metric label="Avance" value={`${metrics.progress}%`} detail="Tareas completadas / tareas registradas" />
      <section className="panel metric-card task-metric"><span className="metric-label">Tareas por estado</span><div className="task-counts">{states.map(([label, count]) => <div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div></section>
      <Metric label="Controles NIST implementados" value={metrics.implementedControls} />
      <section className="panel metric-card test-metric"><span className="metric-label">Pruebas técnicas</span><div className="test-counts"><div><strong>{metrics.passedTests}</strong><span>Aprobadas</span></div><div><strong>{metrics.failedTests}</strong><span>Fallidas</span></div></div></section>
      <Metric label="Riesgos residuales" value={metrics.residualRisks} />
    </section>
    <section className="panel pending-panel">
      <h2>Tareas pendientes</h2>
      {metrics.pendingTasks.length === 0 ? <p className="empty-message">Sin tareas pendientes registradas.</p> : <ul className="pending-list">{metrics.pendingTasks.map((task) => <li key={task.id}><span>{task.title || task.name || 'Tarea sin título'}</span>{task.dueDate && <time dateTime={task.dueDate}>{task.dueDate}</time>}</li>)}</ul>}
    </section>
    {metrics.milestoneProgress.length > 0 && <section className="panel pending-panel"><h2>Avance de hitos</h2><ul className="pending-list">{metrics.milestoneProgress.map((milestone) => <li key={milestone.milestoneId}><span>{milestone.name || 'Hito sin nombre'} · {milestone.completedTasks}/{milestone.taskCount} tareas</span><strong>{milestone.progress}%</strong></li>)}</ul></section>}
  </div>
}

function Metric({ label, value, detail }) {
  return <section className="panel metric-card"><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong>{detail && <span className="metric-detail">{detail}</span>}</section>
}


export default App
