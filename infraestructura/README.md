# Despliegue de HydroSense Lite en AWS TI3062-05

Preparación para dos instancias Ubuntu 24.04 LTS:

- `web-05`: Node.js 22, HydroSense Lite, systemd y Nginx.
- `bd-05`: MySQL en subred privada, sin IP pública ni salida a Internet en el estado final.

Los archivos no contienen contraseñas, certificados, claves privadas ni direcciones inventadas.

## Componentes existentes reutilizados

- Esquema: `../hydrosense-lite/sql/schema.sql`
- Privilegios de referencia: `../hydrosense-lite/sql/runtime-privileges.example.sql`
- Variables: `../hydrosense-lite/.env.example`
- Usuarios de aplicación: `../hydrosense-lite/src/create-user.js`
- Smoke test: `../hydrosense-lite/scripts/smoke-db.mjs`

No se duplica lógica de la aplicación.

## Orden de ejecución

### AWS, antes de SSH

1. Crear `web-05` y `bd-05` con Ubuntu 24.04 LTS.
2. Mantener `web-05` en subred pública y `bd-05` en subred privada.
3. No asignar IP pública a `bd-05`.
4. Permitir TCP 3306 en `bd-05` únicamente desde la IP privada real o Security Group de `web-05`.
5. En el estado final, eliminar la ruta NAT/Internet de `bd-05` y bloquear su salida a Internet con route table y Security Group egress. La instalación inicial de paquetes debe terminar antes.
6. Permitir SSH solo desde el origen administrativo autorizado.

### En bd-05

```bash
sudo env DB_PRIVATE_IP='<IP_PRIVADA_REAL_DE_BD_05>' \
  WEB_PRIVATE_IP='<IP_PRIVADA_REAL_DE_WEB_05>' \
  DB_RUNTIME_USER='hydrosense_app' \
  bash infraestructura/install-bd-05.sh /ruta/al/repositorio
```

Instala MySQL, aplica el esquema existente, crea el usuario SQL con privilegios mínimos y limita el bind a la IP privada.

Antes de activar UFW, añadir el origen administrativo real y comprobar la sesión SSH:

```bash
sudo ufw allow from '<CIDR_ADMIN_REAL>' to any port 22 proto tcp
sudo ufw --force enable
sudo ufw status verbose
```

### En web-05

```bash
sudo bash infraestructura/install-web-05.sh /ruta/al/repositorio
sudo install -m 600 /dev/null /etc/hydrosense-lite.env
sudoedit /etc/hydrosense-lite.env
sudo systemctl enable --now hydrosense-lite
sudo systemctl status hydrosense-lite --no-pager
```

Contenido mínimo de `/etc/hydrosense-lite.env`:

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
DB_HOST=<IP_PRIVADA_REAL_DE_BD_05_O_DNS_PRIVADO>
DB_PORT=3306
DB_NAME=ti3062_05
DB_USER=hydrosense_app
DB_PASSWORD=<SECRETO_REAL>
# DB_TLS_CA_FILE=/etc/hydrosense-lite/db-ca.pem
```

### Usuarios de la aplicación

Usar el usuario SQL de aprovisionamiento, no el usuario runtime:

```bash
cd /opt/hydrosense-lite
sudo -u hydrosense env DB_HOST='<IP_PRIVADA_REAL_DE_BD_05>' DB_PORT=3306 \
  DB_NAME=ti3062_05 DB_USER='<USUARIO_SQL_DE_APROVISIONAMIENTO>' \
  DB_PASSWORD='<SECRETO_SQL_DE_APROVISIONAMIENTO>' \
  npm run create-user -- admin05 admin

sudo -u hydrosense env DB_HOST='<IP_PRIVADA_REAL_DE_BD_05>' DB_PORT=3306 \
  DB_NAME=ti3062_05 DB_USER='<USUARIO_SQL_DE_APROVISIONAMIENTO>' \
  DB_PASSWORD='<SECRETO_SQL_DE_APROVISIONAMIENTO>' \
  npm run create-user -- consulta05 consulta
```

Para producción, evitar secretos en el historial y seguir el procedimiento seguro descrito en `hydrosense-lite/README.md`.

### Nginx y HTTPS

Con certificado y clave instalados fuera del repositorio:

```bash
sudo env DOMAIN='<DOMINIO_REAL>' \
  CERT_FILE='/etc/letsencrypt/live/<DOMINIO_REAL>/fullchain.pem' \
  KEY_FILE='/etc/letsencrypt/live/<DOMINIO_REAL>/privkey.pem' \
  bash infraestructura/configure-nginx.sh
```

Nginx termina TLS, reenvía a `127.0.0.1:3000` y fija `X-Forwarded-Proto=https`.

### Comprobación

```bash
sudo systemctl is-active hydrosense-lite
curl -I https://<DOMINIO_REAL>/login
sudo journalctl -u hydrosense-lite -n 100 --no-pager
cd /opt/hydrosense-lite
SMOKE_URL='https://<DOMINIO_REAL>' \
SMOKE_ADMIN_PASSWORD='<CLAVE_DE_PRUEBA_ADMIN>' \
SMOKE_VIEWER_PASSWORD='<CLAVE_DE_PRUEBA_CONSULTA>' \
node scripts/smoke-db.mjs
```

El smoke test crea datos; usarlo solo contra una base de pruebas.

## Pendientes deliberados

- Sustituir marcadores por valores reales.
- Emitir/instalar certificado y configurar renovación.
- Confirmar AWS Security Groups, route tables, UFW y SSH.
- Si se habilita TLS entre Node y MySQL, instalar la CA y activar `DB_TLS_CA_FILE`.
- Validar respaldo, restauración, monitoreo y rotación de secretos.
