import test from 'node:test';
import assert from 'node:assert/strict';
import { mysqlRepository } from '../src/db.js';

test('el adaptador SQL conserva el identificador de usuario y los litros como parámetros', async () => {
  const calls = [];
  const db = mysqlRepository({ execute: async (...args) => { calls.push(args); return [[]]; } });
  await db.addReading({ department: 7, date: '2026-12-06', liters: '123.50', userId: 4 });
  assert.match(calls[0][0], /INSERT INTO readings.*VALUES \(\?, \?, \?, \?\)/);
  assert.deepEqual(calls[0][1], [7, '2026-12-06', '123.50', 4]);
});

test('historial y resumen aplican el mismo filtro de departamento y período', async () => {
  const calls = [];
  const db = mysqlRepository({ execute: async (...args) => { calls.push(args); return [[]]; } });
  const f = { department: 2, from: '2026-12-01', to: '2026-12-07' };
  await db.history(f);
  await db.summary(f);
  for (const [statement, args] of calls) {
    assert.match(statement, /JOIN departments d ON d.id=r.department_id/);
    assert.match(statement, /WHERE r.department_id = \? AND r.measured_on >= \? AND r.measured_on <= \?/);
    assert.deepEqual(args, [2, '2026-12-01', '2026-12-07']);
  }
  assert.match(calls[0][0], /LIMIT 100$/);
  assert.match(calls[1][0], /SUM\(r.liters\)/);
});
