export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const esc = escapeHtml;
const csrf = (value) => '<input type="hidden" name="_csrf" value="' + esc(value) + '">';
const number = (value) => Number(value).toLocaleString('es-CL', {maximumFractionDigits: 2});
const messages = {
  department: 'Departamento registrado.',
  reading: 'Lectura guardada y disponible en el historial.',
};

export function page(title, body) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · HydroSense Lite</title><link rel="stylesheet" href="/app.css"></head><body><header><div class="wrap banner"><a class="brand" href="/">HydroSense <strong>Lite</strong></a><small>TI3062 · 05</small></div></header><main class="wrap">${body}</main><footer class="wrap">Registro manual de consumo hídrico</footer></body></html>`;
}

export function loginView(session, error) {
  return page('Iniciar sesión', `<section class="card login"><p class="eyebrow">GESTIÓN HÍDRICA</p><h1>Iniciar sesión</h1><p>Ingresa con tu cuenta para consultar o registrar lecturas.</p>${error ? '<p class="notice error" role="alert">' + esc(error) + '</p>' : ''}<form class="stack" method="post" action="/login">${csrf(session.csrf)}<label>Usuario<input required name="username" autocomplete="username" maxlength="40"></label><label>Contraseña<input required type="password" name="password" autocomplete="current-password" maxlength="256"></label><button>Ingresar</button></form></section>`);
}

function options(departments, selected) {
  return departments.map(d => `<option value="${esc(d.id)}"${Number(d.id) === selected ? ' selected' : ''}>${esc(d.code)} · ${esc(d.name)}</option>`).join('');
}

export function dashboardView({ session, departments, readings, summary, filter, flash, error, today }) {
  const canWrite = session.user.role === 'admin';
  const summaries = summary.map(row => `<li><strong>${esc(row.code)}</strong><span>${number(row.total)} L · ${number(row.count)} lectura(s)</span></li>`).join('');
  const data = readings.map(row => `<tr><td>${esc(row.measured_on)}</td><td>${esc(row.code)} · ${esc(row.name)}</td><td>${number(row.liters)} L</td></tr>`).join('');
  const status = Object.hasOwn(messages, flash ?? '') ? messages[flash] : '';
  return page('Consumo de agua', `<div class="heading"><div><p class="eyebrow">SISTEMA DEL CASO</p><h1>Consumo de agua</h1><p>${esc(session.user.username)} · ${canWrite ? 'Administración' : 'Solo consulta'}</p></div><form method="post" action="/logout">${csrf(session.csrf)}<button class="secondary">Cerrar sesión</button></form></div>
  ${status ? '<p class="notice" role="status">' + esc(status) + '</p>' : ''}${error ? '<p class="notice error" role="alert">' + esc(error) + '</p>' : ''}
  ${canWrite ? `<div class="grid"><section class="card"><h2>Nuevo departamento</h2><form class="stack" method="post" action="/departamentos">${csrf(session.csrf)}<label>Código<input required name="code" maxlength="24" placeholder="101"></label><label>Nombre<input required name="name" maxlength="80" placeholder="Departamento 101"></label><button>Guardar departamento</button></form></section><section class="card"><h2>Nueva lectura</h2>${departments.length ? `<form class="stack" method="post" action="/lecturas">${csrf(session.csrf)}<label>Departamento<select required name="department"><option value="">Selecciona un departamento</option>${options(departments)}</select></label><label>Fecha<input required type="date" name="date" value="${esc(today)}"></label><label>Consumo en litros<input required inputmode="decimal" name="liters" placeholder="120,50" maxlength="11"></label><button>Guardar lectura</button></form>` : '<p>Registra primero un departamento para poder ingresar lecturas.</p>'}</section></div>` : ''}
  <section class="card"><h2>Historial</h2><form class="filters" method="get" action="/"><label>Departamento<select name="department"><option value="">Todos</option>${options(departments, filter.department)}</select></label><label>Desde<input type="date" name="from" value="${esc(filter.from)}"></label><label>Hasta<input type="date" name="to" value="${esc(filter.to)}"></label><button type="submit">Filtrar</button><a href="/">Limpiar</a></form>
  <h3>Consumo total por departamento para el filtro actual</h3>${summaries ? '<ul class="summary">' + summaries + '</ul>' : '<p>Sin totales para este período.</p>'}
  <div class="scroll"><table><caption>Últimas 100 lecturas para el filtro actual</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Departamento</th><th scope="col">Consumo</th></tr></thead><tbody>${data || '<tr><td colspan="3">Sin lecturas para mostrar.</td></tr>'}</tbody></table></div></section>`);
}
