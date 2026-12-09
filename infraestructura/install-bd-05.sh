#!/usr/bin/env bash
set -Eeuo pipefail

REPO_ROOT="${1:?Uso: install-bd-05.sh /ruta/al/repositorio}"
: "${DB_PRIVATE_IP:?Define DB_PRIVATE_IP con la IP privada real de bd-05}"
: "${WEB_PRIVATE_IP:?Define WEB_PRIVATE_IP con la IP privada real de web-05}"
DB_RUNTIME_USER="${DB_RUNTIME_USER:-hydrosense_app}"
SCHEMA="$REPO_ROOT/hydrosense-lite/sql/schema.sql"

[[ "$(id -u)" -eq 0 ]] || { echo "Ejecuta con sudo." >&2; exit 1; }
[[ -f "$SCHEMA" ]] || { echo "No existe $SCHEMA" >&2; exit 1; }
[[ "$DB_PRIVATE_IP" != *'<'* && "$WEB_PRIVATE_IP" != *'<'* ]] || { echo "Sustituye los marcadores por IP reales." >&2; exit 1; }
[[ "$DB_RUNTIME_USER" =~ ^[a-zA-Z0-9_]{1,32}$ ]] || { echo "DB_RUNTIME_USER inválido." >&2; exit 1; }

apt-get update
apt-get install -y mysql-server ufw

install -d -m 0755 /etc/mysql/mysql.conf.d
printf '%s\n' '[mysqld]' "bind-address = $DB_PRIVATE_IP" 'skip-name-resolve = 1' \
  > /etc/mysql/mysql.conf.d/60-ti3062-05.cnf
systemctl enable --now mysql
systemctl restart mysql
mysql --protocol=socket -u root < "$SCHEMA"

read -r -s -p "Contraseña para $DB_RUNTIME_USER@$WEB_PRIVATE_IP: " DB_RUNTIME_PASSWORD
printf '\n'
[[ -n "$DB_RUNTIME_PASSWORD" ]] || { echo "La contraseña no puede estar vacía." >&2; exit 1; }
DB_RUNTIME_PASSWORD_SQL=${DB_RUNTIME_PASSWORD//\'/\'\'}
mysql --protocol=socket -u root <<SQL
CREATE USER IF NOT EXISTS '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP' IDENTIFIED BY '$DB_RUNTIME_PASSWORD_SQL';
ALTER USER '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP' IDENTIFIED BY '$DB_RUNTIME_PASSWORD_SQL';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP';
GRANT SELECT ON ti3062_05.app_users TO '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP';
GRANT SELECT, INSERT ON ti3062_05.departments TO '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP';
GRANT SELECT, INSERT ON ti3062_05.readings TO '$DB_RUNTIME_USER'@'$WEB_PRIVATE_IP';
FLUSH PRIVILEGES;
SQL
unset DB_RUNTIME_PASSWORD DB_RUNTIME_PASSWORD_SQL

ufw default deny incoming
ufw default deny outgoing
ufw allow from "$WEB_PRIVATE_IP" to any port 3306 proto tcp
echo "Añade una regla SSH limitada a tu origen administrativo antes de activar UFW."
echo "Aplica también el aislamiento de route table y Security Group en AWS."
