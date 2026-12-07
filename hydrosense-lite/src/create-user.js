import { openPool, mysqlRepository } from './db.js';
import { hashPassword, usernamePattern } from './security.js';

const [, , username, role] = process.argv;
let pool;
try {
  if (!usernamePattern.test(username || '') || !['admin','consulta'].includes(role)) {
    throw new Error('Uso: npm run create-user -- USUARIO admin|consulta');
  }
  if (process.stdin.isTTY) throw new Error('Suministra la contraseña mediante stdin desde un prompt oculto; nunca como argumento.');
  process.stdin.setEncoding('utf8');
  let password = '';
  for await (const chunk of process.stdin) {
    password += chunk;
    if (Buffer.byteLength(password) > 260) throw new Error('Contraseña demasiado larga.');
  }
  password = password.replace(/\r?\n$/, '');
  if (password.length < 12 || Buffer.byteLength(password) > 256) throw new Error('Usa una contraseña única de 12 a 256 bytes.');
  pool = openPool();
  await mysqlRepository(pool).createUser(username, await hashPassword(password), role);
  console.log('Cuenta creada: ' + username + ' (' + role + ').');
} catch (err) {
  console.error(err.code === 'ER_DUP_ENTRY' ? 'Ese nombre de usuario ya existe.' :
    (err.code ? 'No se pudo crear la cuenta (' + err.code + ').' : err.message));
  process.exitCode = 1;
} finally { if (pool) await pool.end(); }
