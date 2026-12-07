import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

const schema = 'ti3062_05';
export function openPool(env = process.env) {
  const port = Number(env.DB_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !env.DB_HOST || !env.DB_USER || !env.DB_PASSWORD ||
      (env.DB_NAME && env.DB_NAME !== schema)) {
    throw new Error('Configura DB_HOST, DB_PORT, DB_USER, DB_PASSWORD y DB_NAME=ti3062_05.');
  }
  if (String(env.DB_USER).toLowerCase() === 'root' && env.NODE_ENV === 'production') {
    throw new Error('No se permite una cuenta root para el proceso web en producción.');
  }
  return mysql.createPool({
    host: env.DB_HOST, port, user: env.DB_USER, password: env.DB_PASSWORD,
    database: schema, dateStrings: true, timezone: 'Z',
    connectionLimit: 6, queueLimit: 20, connectTimeout: 5000,
    ...(env.DB_TLS_CA_FILE ? { ssl: { ca: readFileSync(env.DB_TLS_CA_FILE), rejectUnauthorized: true, verifyIdentity: true } } : {}),
  });
}

function where(filter) {
  const clauses = [], args = [];
  if (filter.department) { clauses.push('r.department_id = ?'); args.push(filter.department); }
  if (filter.from) { clauses.push('r.measured_on >= ?'); args.push(filter.from); }
  if (filter.to) { clauses.push('r.measured_on <= ?'); args.push(filter.to); }
  return [clauses.length ? ' WHERE ' + clauses.join(' AND ') : '', args];
}

export function mysqlRepository(pool) {
  const rows = async (query, args = []) => (await pool.execute(query, args))[0];
  return {
    async findUser(name) { return (await rows('SELECT id, username, password_hash, role FROM app_users WHERE username = ?', [name]))[0]; },
    async listDepartments() { return rows('SELECT id, code, name FROM departments ORDER BY code'); },
    async addDepartment({ code, name }) { await rows('INSERT INTO departments (code, name) VALUES (?, ?)', [code, name]); },
    async addReading({ department, date, liters, userId }) {
      await rows('INSERT INTO readings (department_id, measured_on, liters, created_by) VALUES (?, ?, ?, ?)', [department, date, liters, userId]);
    },
    async history(filter) {
      const [condition, args] = where(filter);
      return rows('SELECT r.id, r.measured_on, r.liters, d.code, d.name FROM readings r JOIN departments d ON d.id=r.department_id' + condition + ' ORDER BY r.measured_on DESC, r.id DESC LIMIT 100', args);
    },
    async summary(filter) {
      const [condition, args] = where(filter);
      return rows('SELECT d.code, COUNT(*) AS count, SUM(r.liters) AS total FROM readings r JOIN departments d ON d.id=r.department_id' + condition + ' GROUP BY d.id, d.code ORDER BY d.code', args);
    },
    async createUser(name, hash, role) {
      await rows('INSERT INTO app_users (username, password_hash, role) VALUES (?, ?, ?)', [name, hash, role]);
    },
  };
}
