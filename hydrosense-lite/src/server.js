import { createApp } from './app.js';
import { mysqlRepository, openPool } from './db.js';

let pool;
try {
  const production = process.env.NODE_ENV === 'production';
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || (production && host !== '127.0.0.1')) {
    throw new Error('PORT inválido o HOST distinto de 127.0.0.1 en producción.');
  }
  pool = openPool();
  await pool.query('SELECT 1');
  const server = createApp(mysqlRepository(pool), { production }).listen(port, host, () => {
    console.log('HydroSense Lite escuchando en ' + host + ':' + port);
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.on('error', (err) => { console.error('No se pudo iniciar el servidor:', err.code || 'ERROR'); process.exitCode = 1; void pool.end(); });
  const stop = () => server.close(() => { void pool.end(); });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (err) {
  console.error('No se pudo conectar o iniciar HydroSense Lite. Revisa la configuración y los permisos SQL.', err.code || '');
  if (pool) await pool.end();
  process.exitCode = 1;
}
