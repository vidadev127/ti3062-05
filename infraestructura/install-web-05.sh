#!/usr/bin/env bash
set -Eeuo pipefail

REPO_ROOT="${1:?Uso: install-web-05.sh /ruta/al/repositorio}"
APP_SOURCE="$REPO_ROOT/hydrosense-lite"
APP_DIR="/opt/hydrosense-lite"

[[ "$(id -u)" -eq 0 ]] || { echo "Ejecuta con sudo." >&2; exit 1; }
[[ -f "$APP_SOURCE/package.json" ]] || { echo "No existe $APP_SOURCE" >&2; exit 1; }

apt-get update
apt-get install -y ca-certificates curl gnupg nginx rsync gettext-base
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
  | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo 'deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main' \
  > /etc/apt/sources.list.d/nodesource.list
apt-get update
apt-get install -y nodejs

id hydrosense >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --create-home --shell /usr/sbin/nologin hydrosense
install -d -o hydrosense -g hydrosense -m 0750 "$APP_DIR"
rsync -a --delete --exclude=.env --exclude=node_modules/ "$APP_SOURCE/" "$APP_DIR/"
chown -R hydrosense:hydrosense "$APP_DIR"
sudo -u hydrosense npm ci --omit=dev --prefix "$APP_DIR"

install -m 0644 "$REPO_ROOT/infraestructura/systemd/hydrosense-lite.service" /etc/systemd/system/hydrosense-lite.service
systemctl daemon-reload
echo "Configura /etc/hydrosense-lite.env antes de iniciar systemd."
