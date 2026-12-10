// Se ejecuta en el mundo aislado de la pestaña AWS tras cargar el GET autenticado.
export function readDepartments() {
  if (location.origin !== 'https://32.193.192.115' || location.pathname !== '/' || location.search ||
      !document.querySelector('form[action="/logout"]')) {
    throw new Error('Inicia sesión en HydroSense Lite en este mismo navegador y vuelve a generar el PDF.')
  }
  const select = document.querySelector('form.filters[action="/"] select[name="department"]')
  if (!select || select.options[0]?.value !== '' || document.querySelector('main [role="alert"]')) {
    throw new Error('No se encontró el catálogo de departamentos en el Historial de HydroSense Lite.')
  }
  const departments = []
  const codes = new Set()
  for (const option of Array.from(select.options).slice(1)) {
    const label = option.textContent.trim()
    const separator = label.indexOf(' · ')
    const code = label.slice(0, separator)
    const name = label.slice(separator + 3)
    if (!option.value || separator < 1 || !/^[A-Z0-9][A-Z0-9-]{0,23}$/.test(code) || !name || codes.has(code)) {
      throw new Error('No se reconoce el formato del catálogo de HydroSense Lite.')
    }
    codes.add(code)
    departments.push({ code, name })
  }
  return { departments, capturedAt: new Date().toISOString() }
}
