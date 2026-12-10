import { useEffect, useState } from 'react'
import { Download, Save } from 'lucide-react'
import { downloadTechnicalPdf, generateTechnicalPdf, REPORT_SECTIONS, reportChecklist, reportMetadata, validReportUrl } from './reportPdf.js'
import { loadSecurityInventory, securityLoginUrl } from './data/securityInventory.js'

export default function ReportModule({ project, onSave }) {
  const { author, siteUrl, repositoryUrl } = reportMetadata(project)
  const [draft, setDraft] = useState(() => ({ author, siteUrl, repositoryUrl }))
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setDraft({ author, siteUrl, repositoryUrl }) }, [author, siteUrl, repositoryUrl])
  const check = reportChecklist(project, draft)
  const ready = check.every((row) => row.ready)
  const change = (event) => { const { name, value } = event.target; setDraft((last) => ({ ...last, [name]: value })); setNotice(''); setError('') }

  async function saveAndMaybeDownload(download) {
    setNotice('')
    setError('')
    const metadata = Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()]))
    if (![metadata.siteUrl, metadata.repositoryUrl].every(validReportUrl)) {
      setError('Los enlaces de portada deben ser URLs HTTPS, sin credenciales.')
      return
    }
    setBusy(true)
    try {
      if (download) {
        setNotice('Consultando la seguridad de WEB-05, BD-05 y AWS…')
        const [latest, securityInventory] = await Promise.all([onSave(metadata), loadSecurityInventory()])
        const pdf = await generateTechnicalPdf(latest, { securityInventory })
        downloadTechnicalPdf(pdf)
        const name = pdf.ready ? 'Documento' : 'Borrador'
        if (securityInventory.sources.some(source => source.state !== 'current')) {
          setNotice('')
          setError(`${name} descargado con fuentes de seguridad no actualizadas. ${securityInventory.error || 'Consulta el detalle y las fechas en el PDF.'}`)
        } else setNotice(`${name} descargado con la consulta de seguridad actualizada (${pdf.pages} páginas).`)
      } else {
        await onSave(metadata)
        setNotice('Portada guardada.')
      }
    } catch (reason) {
      setNotice('')
      setError(reason.message || 'No se pudo generar el documento.')
    } finally { setBusy(false) }
  }

  return <div className="d-grid gap-3">
    <section className="panel p-3 p-md-4">
      <h2 className="h5">Portada y enlaces</h2>
      <p className="text-secondary">El PDF se genera con el proyecto activo, incluido el último dato guardado. Informa la URL publicada cuando exista; escribirla aquí no publica el sitio.</p>
      <form onSubmit={(event) => { event.preventDefault(); void saveAndMaybeDownload(false) }}>
        <div className="row g-3">
          <label className="col-12 col-lg-4">Estudiante
            <input name="author" value={draft.author} onChange={change} className="form-control form-control-sm" maxLength={140} autoComplete="off" />
          </label>
          <label className="col-12 col-lg-4">URL del sistema publicado
            <input name="siteUrl" value={draft.siteUrl} onChange={change} className="form-control form-control-sm" type="url" maxLength={300} placeholder="https://ti3062-05.pages.dev" />
          </label>
          <label className="col-12 col-lg-4">URL del repositorio
            <input name="repositoryUrl" value={draft.repositoryUrl} onChange={change} className="form-control form-control-sm" type="url" maxLength={300} />
          </label>
        </div>
        <div className="d-flex gap-2 flex-wrap mt-3">
          <button type="submit" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" disabled={busy}><Save size={15}/>Guardar portada</button>
          <button type="button" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-2" disabled={busy} onClick={() => void saveAndMaybeDownload(true)}><Download size={15}/>{busy ? 'Procesando…' : 'Generar PDF'}</button>
          <a className="btn btn-outline-secondary btn-sm" href={securityLoginUrl} target="_blank" rel="noopener noreferrer">Autenticar consulta de seguridad</a>
        </div>
      </form>
      {error && <p className="text-danger mt-3 mb-0" role="alert">{error}</p>}
      {notice && <p className="text-success mt-3 mb-0" role="status">{notice}</p>}
    </section>
    <section className="panel p-3 p-md-4">
      <h2 className="h5">Revisión antes de entregar</h2>
      <p className="text-secondary">{ready ? 'Los campos principales están registrados. Revisa el contenido y verifica la infraestructura en vivo antes de entregar.' : 'Puedes descargar un borrador. Las secciones sin evidencia se mantienen visibles y no se inventan resultados.'}</p>
      <ol className="list-group list-group-numbered">
        {check.map((row) => <li key={row.section} className="list-group-item d-flex align-items-start gap-2">
          <div className="me-auto"><strong>{REPORT_SECTIONS[row.section]}</strong><div className="small text-secondary">{row.status}</div></div>
          <span className={'badge ' + (row.ready ? 'text-bg-success' : 'text-bg-secondary')}>{row.ready ? 'Registrado' : 'Pendiente'}</span>
        </li>)}
      </ol>
      <p className="small text-secondary mt-3 mb-0">Las capturas PNG/JPEG admitidas se pueden incrustar. Los otros archivos quedan referenciados por título y archivo o enlace. No adjuntes llaves, contraseñas, secretos TOTP ni códigos de recuperación.</p>
    </section>
  </div>
}
