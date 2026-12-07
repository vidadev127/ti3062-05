import express from 'express';
import { fileURLToPath } from 'node:url';
import { dashboardView, loginView, page } from './views.js';
import { equalToken, hashPassword, token, usernamePattern, verifyPassword } from './security.js';
import { departmentCode, parseDepartment, parseFilter, parseLiters, string, validDate } from './validation.js';

const day = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/Santiago' });
const localDay = () => day.format(new Date());
const ttl = 2 * 60 * 60 * 1000;
const anonymousTtl = 15 * 60 * 1000;
const windowMs = 15 * 60 * 1000;
const maxSessions = 2000;
const maxAttempts = 5000;
const defaultFilter = { department: null, from: '', to: '' };

export function createApp(repo, { production = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 'loopback');
  const cookieName = production ? '__Host-hsl_sid' : 'hsl_sid';
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: production, path: '/' };
  const sessions = new Map(), attempts = new Map();
  const dummyHash = hashPassword(token());
  let nextPrune = 0;
  const clean = (now) => {
    if (now < nextPrune) return;
    nextPrune = now + 60_000;
    for (const [key, entry] of sessions) if (entry.expires <= now) sessions.delete(key);
    for (const [key, entry] of attempts) if (entry.expires <= now) attempts.delete(key);
  };
  const ensure = (req, res) => req.session || startSession(req, res, null);
  const startSession = (req, res, user) => {
    if (req.sessionId) sessions.delete(req.sessionId);
    const lifespan = user ? ttl : anonymousTtl;
    const id = token(), session = { user, csrf: token(), expires: Date.now() + lifespan };
    if (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
    sessions.set(id, session);
    req.sessionId = id;
    req.session = session;
    res.cookie(cookieName, id, { ...cookieOptions, maxAge: lifespan });
    return session;
  };
  const fail = (res, code, title, copy) => res.status(code).send(page(title, `<section class="card"><h1>${title}</h1><p>${copy}</p><a href="/">Volver al inicio</a></section>`));
  const denyAdmin = (req, res, next) => req.session.user.role === 'admin' ? next() :
    fail(res, 403, 'Acceso no autorizado', 'Tu perfil solo puede consultar las lecturas.');
  const signedIn = (req, res, next) => req.session?.user ? next() : res.redirect(303, '/login');
  const validCsrf = (req, res, next) => equalToken(req.body?._csrf, req.session?.csrf) ? next() :
    fail(res, 403, 'Solicitud rechazada', 'Vuelve a cargar la página e inténtalo de nuevo.');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'Cache-Control': 'no-store',
    });
    if (production && !req.secure) return fail(res, 400, 'Se requiere HTTPS', 'Accede desde la dirección HTTPS que publica el proxy.');
    if (production) res.set('Strict-Transport-Security', 'max-age=86400');
    next();
  });
  app.get('/app.css', (_req, res) => res.sendFile(fileURLToPath(new URL('./app.css', import.meta.url))));
  app.use(express.urlencoded({ extended: false, limit: '8kb', parameterLimit: 16 }));
  app.use((req, _res, next) => {
    const now = Date.now(); clean(now);
    const id = (req.headers.cookie || '').split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (id && /^[\w-]{43}$/.test(id)) {
      const session = sessions.get(id);
      if (session?.expires > now) { req.sessionId = id; req.session = session; }
      else if (session) sessions.delete(id);
    }
    next();
  });

  app.get('/login', (req, res) => req.session?.user ? res.redirect(303, '/') : res.send(loginView(ensure(req, res))));
  app.post('/login', validCsrf, async (req, res) => {
    if (req.session.user) return res.redirect(303, '/');
    const now = Date.now(), username = string(req.body.username).toLowerCase();
    const keys = ['ip:' + req.ip, ...(usernamePattern.test(username) ? ['user:' + username] : [])];
    const entries = keys.map(key => {
      const entry = attempts.get(key);
      return entry?.expires > now ? entry : { count: 0, expires: now + windowMs };
    });
    if (entries.some((entry, i) => entry.count >= (i === 0 ? 20 : 8))) {
      return res.status(429).send(loginView(req.session, 'Demasiados intentos. Vuelve a intentar en unos minutos.'));
    }
    entries.forEach((entry, i) => {
      if (!attempts.has(keys[i]) && attempts.size >= maxAttempts) attempts.delete(attempts.keys().next().value);
      attempts.set(keys[i], { ...entry, count: entry.count + 1 });
    });
    const password = req.body.password;
    const account = usernamePattern.test(username) ? await repo.findUser(username) : null;
    const ok = await verifyPassword(password, account?.password_hash || await dummyHash);
    if (!ok || !account || !['admin','consulta'].includes(account.role)) {
      return res.status(401).send(loginView(req.session, 'Usuario o contraseña incorrectos.'));
    }
    attempts.delete('user:' + username);
    startSession(req, res, { id: account.id, username: account.username, role: account.role });
    res.redirect(303, '/');
  });
  app.post('/logout', signedIn, validCsrf, (req, res) => {
    sessions.delete(req.sessionId);
    res.clearCookie(cookieName, cookieOptions).redirect(303, '/login');
  });

  async function renderDashboard(req, res, { filter = defaultFilter, status = 200, error } = {}) {
    const [departments, readings, summary] = await Promise.all([
      repo.listDepartments(), repo.history(filter), repo.summary(filter),
    ]);
    return res.status(status).send(dashboardView({
      session: req.session, departments, readings, summary, filter, error,
      flash: string(req.query.ok), today: localDay(),
    }));
  }
  app.get('/', signedIn, async (req, res) => {
    const filter = parseFilter(req.query);
    return renderDashboard(req, res, filter ? { filter } : { status: 400, error: 'Revisa el departamento y las fechas del filtro.' });
  });
  app.post('/departamentos', signedIn, denyAdmin, validCsrf, async (req, res) => {
    const code = string(req.body.code).toUpperCase(), name = string(req.body.name);
    if (!departmentCode.test(code) || !name || name.length > 80) {
      return renderDashboard(req, res, { status: 400, error: 'Ingresa un código de hasta 24 letras, números o guiones, y un nombre.' });
    }
    try { await repo.addDepartment({ code, name }); } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') return renderDashboard(req, res, { status: 409, error: 'Ya existe un departamento con ese código.' });
      throw err;
    }
    res.redirect(303, '/?ok=department');
  });
  app.post('/lecturas', signedIn, denyAdmin, validCsrf, async (req, res) => {
    const department = parseDepartment(req.body.department), date = string(req.body.date), liters = parseLiters(req.body.liters);
    if (!department || !validDate(date) || liters === null) {
      return renderDashboard(req, res, { status: 400, error: 'Selecciona un departamento, una fecha válida y litros no negativos (hasta dos decimales).' });
    }
    try { await repo.addReading({ department, date, liters, userId: req.session.user.id }); } catch (err) {
      if (err.code === 'ER_NO_REFERENCED_ROW_2') return renderDashboard(req, res, { status: 400, error: 'El departamento o usuario asociado ya no está disponible.' });
      throw err;
    }
    res.redirect(303, '/?ok=reading');
  });

  app.use((_req, res) => fail(res, 404, 'Página no encontrada', 'La dirección solicitada no existe.'));
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status === 413) return fail(res, 413, 'Solicitud demasiado grande', 'Reduce el tamaño de los datos y vuelve a intentarlo.');
    if (err.status === 400) return fail(res, 400, 'Solicitud inválida', 'Comprueba los datos y vuelve a intentarlo.');
    console.error('Error de aplicación:', err.code || err.name || 'ERROR');
    return fail(res, 500, 'No pudimos completar la solicitud', 'Vuelve a intentar. Si persiste, revisa el servicio y la base de datos.');
  });
  return app;
}
