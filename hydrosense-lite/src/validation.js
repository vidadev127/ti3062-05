export const departmentCode = /^[A-Z0-9][A-Z0-9-]{0,23}$/;
export const string = (value) => typeof value === 'string' ? value.trim() : '';
export function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1000-01-01') return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
export function parseDepartment(raw) {
  const input = string(raw);
  return /^[1-9]\d{0,9}$/.test(input) && Number(input) <= 4294967295 ? Number(input) : null;
}
export function parseLiters(raw) {
  const value = string(raw).replace(',', '.');
  return /^\d{1,8}(?:\.\d{1,2})?$/.test(value) ? value : null;
}
export function parseFilter(query) {
  const department = string(query.department), from = string(query.from), to = string(query.to);
  if ((department && !parseDepartment(department)) || (from && !validDate(from)) ||
      (to && !validDate(to)) || (from && to && from > to)) return null;
  return { department: department ? Number(department) : null, from, to };
}
