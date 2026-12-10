#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID == 0 ]] || { echo 'Ejecuta mediante sudo.' >&2; exit 1; }
role=${1:-}
src=$(cd -- "$(dirname -- "$0")" && pwd)
[[ $role == web || $role == bd ]] || { echo 'Uso: sudo bash install.sh web|bd [IPv4 privada de WEB-05 si es bd]' >&2; exit 1; }
expected_ip=10.5.1.146
[[ $role != bd ]] || expected_ip=10.5.2.90
if ! /usr/sbin/ip -4 -o addr show scope global | awk '{sub(/\/.*/, "", $4); print $4}' | grep -Fx "$expected_ip" >/dev/null; then
  echo "La instancia no tiene la IPv4 documentada para $role ($expected_ip). Detén el despliegue y contrasta las evidencias." >&2
  exit 1
fi
if [[ -f /etc/ti3062-security-role.env ]] && ! grep -Fxq "HSL_ROLE=$role" /etc/ti3062-security-role.env; then
  echo 'Ya hay un rol distinto instalado en esta instancia.' >&2
  exit 1
fi

if [[ $role == bd ]]; then
  web_ip=$(/usr/bin/python3 -c 'import ipaddress,sys; print(ipaddress.IPv4Address(sys.argv[1]))' "${2:?Indica la IP privada real de WEB-05}")
  [[ $web_ip == 10.5.1.146 ]] || { echo 'WEB-05 no coincide con la IP privada documentada.' >&2; exit 1; }
  mysql_socket=${HSL_MYSQL_SOCKET:-/var/run/mysqld/mysqld.sock}
  [[ $mysql_socket =~ ^/[a-zA-Z0-9_./-]+$ && -S $mysql_socket ]] || { echo 'Socket MySQL inválido o no encontrado.' >&2; exit 1; }
  mysql=(/usr/bin/mysql --no-defaults --protocol=SOCKET --user=root --socket="$mysql_socket")
  mysql_version=$("${mysql[@]}" --batch --skip-column-names <<< 'SELECT VERSION();')
  [[ $mysql_version == 8.* && $mysql_version != *MariaDB* ]] || { echo 'El recolector SQL requiere MySQL 8.' >&2; exit 1; }
  [[ $("${mysql[@]}" -Nse 'SELECT @@port') == 3306 ]] || { echo 'El puerto efectivo de MySQL no es el 3306 documentado.' >&2; exit 1; }
  "${mysql[@]}" -Nse 'SELECT code, name FROM ti3062_05.departments LIMIT 0'
  if [[ $("${mysql[@]}" -Nse "SELECT COUNT(*) FROM mysql.user WHERE User = 'ti3062_report'") != 0 ]]; then
    echo 'Ya existe ti3062_report. No se modificó la cuenta. Revisa sus grants antes de continuar.' >&2
    exit 1
  fi
  read -rsp 'Contraseña SQL para ti3062_report (64 caracteres hexadecimales): ' db_password
  printf '\n'
  [[ $db_password =~ ^[0-9a-fA-F]{64}$ ]] || { echo 'Contraseña SQL inválida.' >&2; exit 1; }
  "${mysql[@]}" <<SQL
CREATE DATABASE IF NOT EXISTS ti3062_security CHARACTER SET utf8mb4;
CREATE TABLE IF NOT EXISTS ti3062_security.snapshot (id TINYINT UNSIGNED PRIMARY KEY, payload JSON NOT NULL);
INSERT IGNORE INTO ti3062_security.snapshot VALUES (1, JSON_OBJECT());
CREATE USER 'ti3062_report'@'$web_ip' IDENTIFIED BY '$db_password' REQUIRE SSL;
GRANT SELECT ON ti3062_security.snapshot TO 'ti3062_report'@'$web_ip';
GRANT SELECT (code, name) ON ti3062_05.departments TO 'ti3062_report'@'$web_ip';
SQL
  unset db_password
  group=root
else
  [[ -x /usr/bin/node && -x /usr/bin/rsync && -f "$src/node_modules/mysql2/package.json" ]] || {
    echo 'Falta Node, rsync o el paquete WEB con sus dependencias. Usa el archivo preparado en Windows.' >&2; exit 1;
  }
  getent passwd ti3062-report >/dev/null || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin ti3062-report
  [[ $(id -u ti3062-report) != 0 && $(id -gn ti3062-report) == ti3062-report ]] || {
    echo 'La cuenta de servicio existente no coincide con el usuario no privilegiado esperado.' >&2; exit 1;
  }
  group=ti3062-report
fi

install -d -o root -g root -m 0755 /opt/ti3062-security
install -d -o root -g "$group" -m 2750 /var/lib/ti3062-security-collect
chmod 2750 /var/lib/ti3062-security-collect
install -o root -g root -m 0644 "$src/collect.py" /opt/ti3062-security/
install -o root -g root -m 0644 "$src/ti3062-security-collect.service" "$src/ti3062-security-collect.timer" /etc/systemd/system/
umask 077
printf 'HSL_ROLE=%s\n' "$role" > /etc/ti3062-security-role.env
if [[ $role == bd ]]; then
  printf 'HSL_MYSQL_SOCKET=%s\n' "$mysql_socket" >> /etc/ti3062-security-role.env
fi
if [[ $role == web ]]; then
  install -d -o root -g root -m 0755 /opt/ti3062-security/node_modules
  # --perms applies these modes even to existing files, regardless of umask.
  rsync -rt --perms --delete --chmod=D755,F644 -- "$src/node_modules/" /opt/ti3062-security/node_modules/
  install -o root -g root -m 0644 "$src/api.mjs" /opt/ti3062-security/
  install -o root -g root -m 0644 "$src/ti3062-security-api.service" /etc/systemd/system/
  install -o root -g root -m 0644 "$src/nginx.conf" /etc/nginx/snippets/ti3062-security.conf
fi
systemctl daemon-reload
systemctl enable --now ti3062-security-collect.timer
systemctl start ti3062-security-collect.service
if [[ $role == web ]]; then
  echo 'Ahora configura /etc/ti3062-security-api.env, habilita la API e incluye el snippet solo en Nginx HTTPS.'
fi
