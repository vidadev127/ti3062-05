// Ejecutar solo contra una instalación de prueba iniciada desde src/server.js.
// Crea un departamento y una lectura de prueba distintos en cada ejecución.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const {
  SMOKE_URL = 'http://127.0.0.1:3000', SMOKE_ADMIN = 'admin05', SMOKE_VIEWER = 'consulta05',
  SMOKE_ADMIN_PASSWORD, SMOKE_VIEWER_PASSWORD,
} = process.env;
assert.ok(SMOKE_ADMIN_PASSWORD && SMOKE_VIEWER_PASSWORD, 'Faltan contraseñas de las cuentas de prueba en el entorno.');

const csrf = (html) => html.match(/name="_csrf" value="([\w-]+)"/)?.[1];
function session() {
  let cookie = '';
  return async (path, fields) => {
    const response = await fetch(new URL(path, SMOKE_URL), {
      method: fields ? 'POST' : 'GET', redirect: 'manual', headers: cookie ? {cookie} : undefined,
      body: fields ? new URLSearchParams(fields) : undefined,
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: response.status, location: response.headers.get('location'), body: await response.text() };
  };
}
async function enter(username, password) {
  const request = session(), login = await request('/login');
  assert.equal(login.status, 200);
  assert.equal((await request('/login', { _csrf: csrf(login.body), username, password })).status, 303);
  return request;
}

const admin = await enter(SMOKE_ADMIN, SMOKE_ADMIN_PASSWORD);
const code = 'QA-' + randomBytes(4).toString('hex').toUpperCase();
const board = await admin('/');
assert.equal((await admin('/departamentos', {
  _csrf: csrf(board.body), code, name: 'Departamento de integración',
})).location, '/?ok=department');

const updated = await admin('/');
const department = updated.body.match(new RegExp('<option value="(\\d+)">' + code + ' ·'))?.[1];
assert.ok(department);
for (const date of ['2026-12-06', '2026-11-30']) {
  assert.equal((await admin('/lecturas', {
    _csrf: csrf(updated.body), department, date, liters: date === '2026-12-06' ? '123,50' : '50',
  })).location, '/?ok=reading');
}

const viewer = await enter(SMOKE_VIEWER, SMOKE_VIEWER_PASSWORD);
const history = await viewer('/?department=' + department + '&from=2026-12-01&to=2026-12-07');
assert.match(history.body, new RegExp(code));
assert.match(history.body, /123,5 L/);
assert.doesNotMatch(history.body, /2026-11-30/);
assert.equal((await viewer('/lecturas', {
  _csrf: csrf(history.body), department, date:'2026-12-06', liters:'20',
})).status, 403);
console.log('Integración HTTP + BD: admin registra, otro usuario lee lo persistido, filtros/totales funcionan y consulta no escribe.');
