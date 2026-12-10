import { readDepartments } from './readDepartments.js'

const dashboard = 'https://32.193.192.115/'
const reportOrigin = 'https://ti3062-05.pages.dev'

async function readFreshDashboard(windowId) {
  // Una navegación HTTPS de primer nivel usa la sesión normal, incluida la cookie SameSite=Lax.
  const { id } = await chrome.tabs.create({ windowId, url: dashboard, active: false })
  try {
    const deadline = Date.now() + 12000
    while (Date.now() < deadline) {
      const { status, url } = await chrome.tabs.get(id)
      if (status === 'complete' && url?.startsWith(dashboard)) {
        if (url !== dashboard) throw new Error('Inicia sesión en HydroSense Lite en este mismo navegador y vuelve a generar el PDF.')
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: readDepartments })
        if (!result) throw new Error('No se pudo leer el catálogo de HydroSense Lite.')
        return result
      }
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    throw new Error('HydroSense Lite no respondió por HTTPS a tiempo. Revisa el acceso y vuelve a intentar.')
  } finally {
    await chrome.tabs.remove(id).catch(() => {})
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'read-hydrosense-departments') return
  // Pages navega dentro del mismo documento. El content script comprueba la ruta
  // actual en el clic; aquí comprobamos el origen y el marco que envió el mensaje.
  const origin = sender.origin ?? (sender.url && new URL(sender.url).origin)
  if (sender.frameId !== 0 || !sender.tab || origin !== reportOrigin) {
    respond({ error: 'La consulta solo está disponible en la pestaña principal de TI3062-05 en Cloudflare Pages.' })
    return
  }
  readFreshDashboard(sender.tab.windowId).then(
    snapshot => respond({ snapshot }),
    error => respond({ error: error.message || 'No se pudo consultar HydroSense Lite.' }),
  )
  return true
})
