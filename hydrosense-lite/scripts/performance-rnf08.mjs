#!/usr/bin/env node
// Prueba independiente de RNF-08 para una instancia de prueba autorizada.
// No sigue redirecciones y no desactiva la validación TLS de Node.js.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';

const USERS = 5;
const OPERATIONS_PER_USER = 20;
const TOTAL_OPERATIONS = USERS * OPERATIONS_PER_USER;
const P95_LIMIT_MS = 3000;
const TIMEOUT_MS = 30_000;
// Configuración efectiva de src/app.js: ventana de 15 min, 8 intentos por usuario y 20 por IP.
// No se modifica desde este script; solo se usa para esperar ante HTTP 429 sin Retry-After.
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_RETRIES = 2;
const rateLimitEvents = [];

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const baseUrl = new URL(arg('--url', process.env.HSL_PERF_URL || 'https://32.193.192.115'));
const username = process.env.HSL_PERF_USERNAME;
const password = process.env.HSL_PERF_PASSWORD;
const outputPath = arg('--output', process.env.HSL_PERF_OUTPUT || `output/performance/rnf-08-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
assert.equal(baseUrl.protocol, 'https:', 'La URL debe usar HTTPS.');
assert.ok(username, 'Falta HSL_PERF_USERNAME en el entorno.');
assert.ok(password, 'Falta HSL_PERF_PASSWORD en el entorno.');
assert.ok(!process.env.NODE_TLS_REJECT_UNAUTHORIZED || process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'No se permite desactivar la validación TLS.');

const csrfFrom = (html) => html.match(/name="_csrf" value="([\w-]+)"/)?.[1];
const departmentFrom = (html, code) => html.match(new RegExp(`<option value="(\\d+)">${code} ·`))?.[1];
const nowIso = () => new Date().toISOString();
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const retryAfterMs = (value) => {
  if (!value) return RATE_LIMIT_WINDOW_MS;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : RATE_LIMIT_WINDOW_MS;
};
const cookieParts = (response) => {
  const values = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
  return values.map((value) => value.split(';', 1)[0]).filter(Boolean);
};

class Session {
  constructor(id) {
    this.id = id;
    this.cookies = new Map();
    this.csrf = null;
    this.department = null;
    this.departmentCode = `PERF-RNF08-${id}-${randomBytes(3).toString('hex').toUpperCase()}`;
  }

  cookieHeader() {
    return [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  }

  async request(path, { method = 'GET', fields, expectedStatus, expectedLocation, acceptedStatuses = [] } = {}) {
    const url = new URL(path, baseUrl);
    const headers = { accept: 'text/html', ...(this.cookies.size ? { cookie: this.cookieHeader() } : {}) };
    const body = fields ? new URLSearchParams(fields) : undefined;
    if (body) headers['content-type'] = 'application/x-www-form-urlencoded';
    const started = performance.now();
    let response;
    try {
      response = await fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw new Error(`VU${this.id} ${method} ${path}: ${error.message}`);
    }
    for (const cookie of cookieParts(response)) {
      const separator = cookie.indexOf('=');
      if (separator > 0) this.cookies.set(cookie.slice(0, separator), cookie.slice(separator + 1));
    }
    const text = await response.text();
    const elapsedMs = performance.now() - started;
    if (response.status === 429) {
      rateLimitEvents.push({ phase: 'request', virtualUser: this.id, method, path, retryAfter: response.headers.get('retry-after'), observedAt: nowIso() });
    }
    if (expectedStatus !== undefined && response.status !== expectedStatus && !acceptedStatuses.includes(response.status)) {
      throw new Error(`VU${this.id} ${method} ${path}: se esperaba HTTP ${expectedStatus}, se obtuvo ${response.status}`);
    }
    if (expectedLocation !== undefined && response.status === expectedStatus && response.headers.get('location') !== expectedLocation) {
      throw new Error(`VU${this.id} ${method} ${path}: Location inesperado (${response.headers.get('location') || 'ausente'})`);
    }
    return { response, text, elapsedMs };
  }

  async login() {
    const screen = await this.request('/login', { expectedStatus: 200 });
    this.csrf = csrfFrom(screen.text);
    assert.ok(this.csrf, `VU${this.id}: no se encontró CSRF en /login.`);
    for (let attempt = 0; attempt <= MAX_AUTH_RETRIES; attempt += 1) {
      const login = await this.request('/login', {
        method: 'POST', fields: { _csrf: this.csrf, username, password }, expectedStatus: 303, expectedLocation: '/', acceptedStatuses: [429],
      });
      if (login.response.status !== 429) break;
      if (attempt === MAX_AUTH_RETRIES) throw new Error(`VU${this.id} POST /login: HTTP 429 después de ${MAX_AUTH_RETRIES + 1} intentos respetando la ventana configurada.`);
      const delay = retryAfterMs(login.response.headers.get('retry-after'));
      Object.assign(rateLimitEvents.at(-1), { phase: 'authentication', waitedMs: delay, finding: 'HTTP 429 observado; causa no determinada hasta revisar la configuración y el estado del limitador.' });
      console.warn(`VU${this.id}: HTTP 429 en autenticación; esperando ${Math.ceil(delay / 1000)} s según Retry-After o ventana configurada.`);
      await wait(delay);
      const refreshed = await this.request('/login', { expectedStatus: 200 });
      this.csrf = csrfFrom(refreshed.text);
      assert.ok(this.csrf, `VU${this.id}: no se encontró CSRF tras esperar el limitador.`);
    }
    const dashboard = await this.request('/', { expectedStatus: 200 });
    this.csrf = csrfFrom(dashboard.text);
    assert.ok(this.csrf, `VU${this.id}: no se encontró CSRF autenticado.`);
  }

  async setupDepartment() {
    const dashboard = await this.request('/', { expectedStatus: 200 });
    this.csrf = csrfFrom(dashboard.text);
    const created = await this.request('/departamentos', {
      method: 'POST', fields: { _csrf: this.csrf, code: this.departmentCode, name: `Rendimiento RNF-08 VU${this.id}` },
      expectedStatus: 303, expectedLocation: '/?ok=department',
    });
    assert.equal(created.response.status, 303);
    const updated = await this.request('/', { expectedStatus: 200 });
    this.csrf = csrfFrom(updated.text);
    this.department = departmentFrom(updated.text, this.departmentCode);
    assert.ok(this.department, `VU${this.id}: no se pudo recuperar el departamento de prueba.`);
  }

  async measuredQuery(index) {
    const result = await this.request(`/?department=${encodeURIComponent(this.department)}&from=2020-01-01&to=2099-12-31`, { expectedStatus: 200, acceptedStatuses: [429] });
    const functional = result.text.includes(this.departmentCode) && result.text.includes('Consumo de agua') && !result.text.includes('Iniciar sesión');
    return { kind: 'consulta', index, elapsedMs: result.elapsedMs, status: result.response.status, functional };
  }

  async measuredReading(index) {
    const date = `2026-12-${String(10 + ((this.id + index) % 18)).padStart(2, '0')}`;
    const liters = String(10 + this.id + (index % 10));
    const result = await this.request('/lecturas', {
      method: 'POST', fields: { _csrf: this.csrf, department: this.department, date, liters },
      expectedStatus: 303, expectedLocation: '/?ok=reading', acceptedStatuses: [429],
    });
    return { kind: 'registro', index, elapsedMs: result.elapsedMs, status: result.response.status, functional: result.response.status === 303 && result.response.headers.get('location') === '/?ok=reading' };
  }
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function statistics(samples) {
  const times = samples.map((sample) => sample.elapsedMs).sort((a, b) => a - b);
  const successful = samples.filter((sample) => sample.status >= 200 && sample.status < 400 && sample.functional);
  return {
    measuredRequests: samples.length,
    successfulRequests: successful.length,
    failedRequests: samples.length - successful.length,
    successPercent: samples.length ? (successful.length / samples.length) * 100 : 0,
    averageMs: times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : null,
    medianMs: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    maxMs: times.length ? times[times.length - 1] : null,
  };
}

async function main() {
  const startedAt = nowIso();
  const sessions = Array.from({ length: USERS }, (_, index) => new Session(index + 1));
  // La autenticación y preparación quedan fuera de las métricas y se realizan secuencialmente.
  for (const session of sessions) {
    await session.login();
    await session.setupDepartment();
  }
  const samples = (await Promise.all(sessions.map(async (session) => {
    const userSamples = [];
    for (let index = 0; index < OPERATIONS_PER_USER; index += 1) {
      userSamples.push(index % 2 === 0 ? await session.measuredQuery(index) : await session.measuredReading(index));
    }
    return userSamples;
  }))).flat();
  assert.equal(samples.length, TOTAL_OPERATIONS);
  const summary = statistics(samples);
  const result = {
    schemaVersion: 1, target: baseUrl.origin, startedAt, finishedAt: nowIso(),
    tlsValidation: 'enabled (Node.js default; NODE_TLS_REJECT_UNAUTHORIZED=0 rejected)',
    virtualUsers: USERS, operationsPerUser: OPERATIONS_PER_USER, measuredOperations: ['consulta autenticada GET /', 'registro autenticado POST /lecturas'],
    testDataPrefix: 'PERF-RNF08-', credentials: 'provided via environment variables; not persisted',
    summary, technicalFindings: rateLimitEvents.length ? [{ type: 'HTTP_429', count: rateLimitEvents.length, detail: 'Se observaron respuestas 429; se registran como hallazgo técnico sin atribuir una causa definitiva.' }] : [], rateLimitEvents,
    rnf08: { limitMs: P95_LIMIT_MS, p95Ms: summary.p95Ms, verified: summary.p95Ms !== null && summary.p95Ms <= P95_LIMIT_MS && summary.failedRequests === 0 },
    samples: samples.map(({ kind, index, elapsedMs, status, functional }) => ({ kind, index, elapsedMs: Number(elapsedMs.toFixed(3)), status, functional })),
  };
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('\nHydroSense Lite - prueba RNF-08');
  console.log(`Objetivo: ${baseUrl.origin} | VU: ${USERS} | operaciones medidas: ${samples.length}`);
  console.log(`Exitosas: ${summary.successfulRequests}/${summary.measuredRequests} (${summary.successPercent.toFixed(2)}%)`);
  console.log(`Promedio: ${summary.averageMs.toFixed(2)} ms | Mediana: ${summary.medianMs.toFixed(2)} ms | p95: ${summary.p95Ms.toFixed(2)} ms | Máximo: ${summary.maxMs.toFixed(2)} ms`);
  console.log(`RNF-08 (p95 <= ${P95_LIMIT_MS} ms): ${result.rnf08.verified ? 'VERIFICADO' : 'NO VERIFICADO'}`);
  console.log(`Resultados JSON: ${outputPath}`);
  if (!result.rnf08.verified) process.exitCode = 2;
}

main().catch((error) => { console.error(`ERROR: ${error.message}`); process.exitCode = 1; });
