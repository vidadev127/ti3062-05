#!/usr/bin/env bash
set -Eeuo pipefail

: "${DOMAIN:?Define DOMAIN con el dominio real}"
: "${CERT_FILE:?Define CERT_FILE con la ruta real del certificado}"
: "${KEY_FILE:?Define KEY_FILE con la ruta real de la clave privada}"
[[ "$(id -u)" -eq 0 ]] || { echo "Ejecuta con sudo." >&2; exit 1; }
[[ -r "$CERT_FILE" && -r "$KEY_FILE" ]] || { echo "Certificado o clave no legibles." >&2; exit 1; }

export DOMAIN CERT_FILE KEY_FILE
envsubst '${DOMAIN} ${CERT_FILE} ${KEY_FILE}' \
  < "$(dirname "$0")/nginx/hydrosense-lite.conf.template" \
  > /etc/nginx/sites-available/hydrosense-lite
ln -sfn /etc/nginx/sites-available/hydrosense-lite /etc/nginx/sites-enabled/hydrosense-lite
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx
