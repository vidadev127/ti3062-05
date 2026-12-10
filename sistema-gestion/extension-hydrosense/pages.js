import { saveReportMetadata } from '../src/data/projectStore.js'
import { downloadTechnicalPdf, generateTechnicalPdf } from '../src/reportPdf.js'

let generating = false

// Integra el botón de la versión ya publicada sin desplegar ni enviar datos a Pages.
document.addEventListener('click', async event => {
  if (!event.isTrusted || location.pathname !== '/documento-tecnico') return
  const button = event.target.closest?.('button')
  const form = button?.form
  if (!form?.elements.siteUrl || button.textContent.trim() !== 'Generar PDF') return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (generating) return
  generating = true

  const status = document.createElement('p')
  status.className = 'small mt-3 mb-0'
  status.setAttribute('role', 'status')
  form.parentElement.querySelector('[data-hydrosense-status]')?.remove()
  status.dataset.hydrosenseStatus = ''
  status.textContent = 'Consultando los departamentos de HydroSense Lite…'
  form.after(status)

  try {
    const response = await chrome.runtime.sendMessage({ type: 'read-hydrosense-departments' })
    if (!response) throw new Error('La extensión no respondió. Pulsa Recargar en la extensión y luego recarga esta página.')
    if (response.error) throw new Error(response.error)
    const { snapshot } = response
    if (!Array.isArray(snapshot?.departments) || typeof snapshot.capturedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.capturedAt))) {
      throw new Error('La extensión no devolvió un catálogo actualizado de HydroSense Lite. No se generó el PDF.')
    }
    const inputs = new FormData(form)
    const metadata = Object.fromEntries(['author', 'siteUrl', 'repositoryUrl'].map(key => [key, String(inputs.get(key) ?? '').trim()]))
    const project = await saveReportMetadata(metadata)
    downloadTechnicalPdf(await generateTechnicalPdf(project, { departmentSnapshot: snapshot }))
    status.textContent = `PDF generado con ${snapshot.departments.length} departamentos consultados en AWS.`
  } catch (error) {
    status.classList.add('text-danger')
    status.textContent = error.message || 'No se pudo generar el PDF con datos actualizados.'
  } finally {
    generating = false
  }
}, true)
