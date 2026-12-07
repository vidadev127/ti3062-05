import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/security.js';
import { parseFilter, parseLiters, validDate } from '../src/validation.js';

const password = 'test-only reading passphrase';
const digest = await hashPassword(password);
function fixture() {
  const departments = [], readings = [];
  const people = {
    admin05: { id: 1, username: 'admin05', password_hash: digest, role: 'admin' },
    consulta05: { id: 2, username: 'consulta05', password_hash: digest, role: 'consulta' },
  };
  const filterRows = (f) => readings.filter(r => (!f.department || f.department === r.department) &&
    (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to)).map(r => {
    const d = departments.find(d => d.id === r.department);
    return { measured_on: r.date, liters: r.liters, code: d.code, name: d.name };
  });
  return {
    departments, readings,
    findUser: async (name) => people[name],
    listDepartments: async () => departments,
    addDepartment: async (d) => {
      if (departments.some(a => a.code === d.code)) throw Object.assign(new Error(), { code: 'ER_DUP_ENTRY' });
      departments.push({ ...d, id: departments.length + 1 });
    },
    addReading: async (r) => {
      if (!departments.some(d => d.id === r.department)) throw Object.assign(new Error(), { code: 'ER_NO_REFERENCED_ROW_2' });
      readings.push(r);
    },
    history: async (f) => filterRows(f),
    summary: async (f) => Array.from(Map.groupBy(filterRows(f), r => r.code),
      ([code, rows]) => ({ code, count: rows.length, total: rows.reduce((sum, r) => sum + Number(r.liters), 0) })),
  };
}

async function run(t, settings) {
  const repo = fixture(), server = createApp(repo, settings).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  function client() {
    let cookie = '';
    return async (path, { fields, headers = {} } = {}) => {
      const res = await fetch(origin + path, {
        method: fields ? 'POST' : 'GET', redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...headers },
        body: fields ? new URLSearchParams(fields) : undefined,
      });
      const c = res.headers.get('set-cookie');
      if (c) cookie = c.split(';')[0];
      return { status: res.status, location: res.headers.get('location'), cookieHeader: c, html: await res.text() };
    };
  }
  return { repo, client };
}
const csrf = (html) => html.match(/name="_csrf" value="([\w-]+)"/)?.[1];
async function login(send, username = 'admin05') {
  const screen = await send('/login');
  const answer = await send('/login', { fields: { _csrf: csrf(screen.html), username, password } });
  assert.equal(answer.status, 303);
  return answer;
}

test('el acceso requiere sesión; el login rota cookie y el logout revoca sesión', async (t) => {
  const { client } = await run(t), request = client();
  assert.equal((await request('/')).location, '/login');
  const form = await request('/login');
  const result = await request('/login', { fields: { username: 'admin05', password, _csrf: csrf(form.html) } });
  assert.equal(result.status, 303);
  assert.notEqual(result.cookieHeader.split(';')[0], form.cookieHeader.split(';')[0]);
  assert.match(result.cookieHeader, /HttpOnly/);
  assert.match(result.cookieHeader, /SameSite=Lax/);
  const board = await request('/');
  assert.equal(board.status, 200);
  const out = await request('/logout', {fields: {_csrf: csrf(board.html)}});
  assert.equal(out.location, '/login');
  assert.equal((await request('/')).location, '/login');
});

test('administración crea departamento y lecturas, filtra por fecha y muestra totales', async (t) => {
  const { client, repo } = await run(t), request = client();
  await login(request);
  const key = csrf((await request('/')).html);
  assert.equal((await request('/departamentos', {fields: {_csrf: key, code:'101', name:'Depto 101'}})).location, '/?ok=department');
  for (const [date, liters] of [['2026-12-06','123,50'],['2026-11-30','50']]) {
    assert.equal((await request('/lecturas', {fields: {_csrf:key, department:'1', date, liters}})).location, '/?ok=reading');
  }
  assert.equal(repo.readings.length, 2);
  assert.equal(repo.readings[0].liters, '123.50');
  const page = await request('/?department=1&from=2026-12-01&to=2026-12-07');
  assert.equal(page.status, 200);
  assert.match(page.html, /123,5 L/);
  assert.doesNotMatch(page.html, /2026-11-30/);
});

test('perfil consulta no puede escribir y no recibe los formularios', async (t) => {
  const { client, repo } = await run(t), request = client();
  await login(request, 'consulta05');
  const page = await request('/');
  assert.match(page.html, /Solo consulta/);
  assert.doesNotMatch(page.html, /Nueva lectura/);
  const key = csrf(page.html);
  assert.equal((await request('/departamentos', {fields: {_csrf:key, code:'X', name:'x'}})).status, 403);
  assert.equal((await request('/lecturas', {fields: {_csrf:key, department:'1', date:'2026-12-06', liters:'20'}})).status, 403);
  assert.equal(repo.readings.length + repo.departments.length, 0);
});

test('no guarda sin CSRF o con valores inválidos y detecta códigos repetidos', async (t) => {
  const { client, repo } = await run(t), request = client();
  await login(request);
  const key = csrf((await request('/')).html);
  assert.equal((await request('/departamentos', {fields:{code:'X', name:'x'}})).status, 403);
  assert.equal((await request('/departamentos', {fields:{_csrf:key, code:'101', name:'Depto'}})).status, 303);
  assert.equal((await request('/departamentos', {fields:{_csrf:key, code:'101', name:'Otro'}})).status, 409);
  assert.equal((await request('/lecturas', {fields:{_csrf:key, department:'1', date:'2026-02-30', liters:'4'}})).status, 400);
  assert.equal((await request('/lecturas', {fields:{_csrf:key, department:'2', date:'2026-12-06', liters:'4'}})).status, 400);
  assert.equal(repo.readings.length, 0);
});

test('en producción exige HTTPS y entrega cookie segura detrás del proxy local', async (t) => {
  const { client } = await run(t, { production: true });
  const request = client();
  assert.equal((await request('/login')).status, 400);
  const form = await request('/login', { headers: {'x-forwarded-proto':'https'} });
  assert.equal(form.status, 200);
  assert.match(form.cookieHeader, /^__Host-hsl_sid=/);
  assert.match(form.cookieHeader, /; Secure/);
});

test('rechaza contraseña incorrecta, y scrypt no guarda la contraseña en texto', async (t) => {
  const { client } = await run(t), request = client();
  assert.doesNotMatch(digest, /test-only reading passphrase/);
  assert.equal(await verifyPassword(password, digest), true);
  assert.equal(await verifyPassword('distinta', digest), false);
  const form = await request('/login');
  const wrong = await request('/login', {fields:{_csrf:csrf(form.html), username:'admin05', password:'incorrecta'}});
  assert.equal(wrong.status, 401);
  assert.equal((await request('/')).location, '/login');
});

test('valida fechas reales y rangos e interpreta coma decimal', () => {
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(parseLiters('0'), '0');
  assert.equal(parseLiters('15,25'), '15.25');
  assert.equal(parseLiters('-1'), null);
  assert.equal(parseLiters('1e3'), null);
  assert.equal(parseFilter({from:'2026-12-07',to:'2026-12-06'}), null);
});
