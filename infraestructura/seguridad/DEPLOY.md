# TI3062-05: publicar y verificar la consulta de seguridad

Esta integración está preparada y probada localmente, no desplegada ni validada contra AWS. Recupera primero el acceso administrativo autorizado a las dos instancias. No desactives UFW, restricciones de SSH, MFA ni validación TLS.

## Inventario documentado y límites de la revisión

| Componente | Documentado en el repositorio | Confirmar antes de instalar |
| --- | --- | --- |
| WEB-05 | `10.5.1.146/24`, subred `10.5.1.0/24`, Elastic IP `32.193.192.115`; `hydrosense-lite.service` usa `hydrosense`, código `/opt/hydrosense-lite`, entorno `/etc/hydrosense-lite.env` y proxy Nginx a `127.0.0.1:3000`. | IP, sitio Nginx **activo**, certificado HTTPS y `/login` con HTTP 200. [CIERRE_54](../../evidencias/CIERRE_54_HTTPS_IP_Elastica.png) es histórica. |
| BD-05 | `10.5.2.90/24`, subred privada `10.5.2.0/24` en `10.5.0.0/16`, sin IP pública ni NAT según la evidencia; MySQL 8 en puerto 3306, esquema `ti3062_05`; [CIERRE_31](../../evidencias/CIERRE_31_MySQL_Privilegios_Definitivos.png) documenta `hydrosense_app@10.5.1.146`. | Dirección/puerto, socket, CA y nombre DNS del certificado MySQL. [AWS_21](../../evidencias/AWS_21_Conexion_MySQL_TLS.png) acredita tráfico cifrado en su fecha, no la ruta CA ni el SAN. |
| SSH / respaldos | `admin05` con sudo, grupos `admin05`, `dev05`, `audit05` y llave + TOTP; `/dev/mapper/respaldos05` asociado a `/respaldos` ([CIERRE_13](../../evidencias/CIERRE_13_BD_LUKS_reapertura.png)). | Sesión desde IP autorizada, contexto SSH `Match` y estado del montaje sin abrir ni cambiar el volumen. |
| AWS / Pages | Región `us-east-1`; proyecto Pages `ti3062-05`; API nueva en `127.0.0.1:3040` de WEB-05. | IDs EC2 reales, rol IAM disponible, modo de despliegue de Pages y puerto 3040 libre. |

Si cambió una IP, para: el instalador rechaza una topología distinta. No ejecutes los instaladores originales. Esta instalación no modifica `hydrosense_app`, el TLS de MySQL, el código de HydroSense, SSH, UFW ni las rutas.

## Cómo se actualiza

`Generar PDF` → `/api/seguridad` en Pages → HTTPS a Nginx en WEB-05 → API Node en `127.0.0.1:3040`. La Function autentica al lector, usa un secreto diferente para hablar con WEB-05 y no reenvía la credencial del lector al origen. Node lee los snapshots de ambas máquinas y consulta AWS en paralelo. **WEB-05 y BD-05 solo se marcan actualizadas si la recolección comenzó al recibir la solicitud o después de ella.** Para BD-05, se mide a partir de la primera lectura en el reloj de MySQL de esa misma instancia. Los recolectores vuelven a programarse seis segundos después de terminar; la consulta de OS espera unos 17 segundos. Si no llega un resultado nuevo, el PDF omite filas históricas e indica la última consulta válida conocida. Sin API, también se genera el informe, pero las fuentes quedan como no actualizadas. Solo se guardan fechas en la sesión del navegador, nunca el inventario en el JSON del proyecto.

BD-05 escribe el snapshot en una tabla separada por el socket local MySQL; WEB-05 solo tiene `SELECT` de esa fila y de `code,name` del catálogo de HydroSense. Usa el mismo canal privado TCP 3306, con TLS y verificación de identidad. Node no es root. El script fijo, propiedad de root, hace las consultas locales privilegiadas (`sshd -T`, `ufw`, `auditctl`, estado de cuentas y MySQL local por socket). No recibe comandos ni argumentos del navegador. No publica hashes, variables de entorno, consultas SQL en curso, argumentos de procesos, configuración de autenticación privada ni contenido de respaldos.

Una contraseña Unix bloqueada no demuestra que todos los mecanismos de acceso estén bloqueados: el PDF separa ese estado, la expiración, la shell y la política efectiva de SSH. Asimismo, `sudo -l` indica si esa cuenta tiene autorizaciones enumeradas, no que pueda ejecutar cualquier comando.

## 1. Windows — preparar y transferir

Desde la raíz del repositorio, en PowerShell:

```powershell
Push-Location infraestructura/seguridad
npm.cmd ci --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund --no-bin-links
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'No se pudieron preparar las dependencias.' }
$common = @('install.sh', 'collect.py', 'ti3062-security-collect.service', 'ti3062-security-collect.timer')
tar.exe -czf "$env:TEMP/ti3062-security-bd.tgz" @common
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'Falló el paquete BD.' }
tar.exe -czf "$env:TEMP/ti3062-security-web.tgz" @common api.mjs nginx.conf ti3062-security-api.service node_modules
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'Falló el paquete WEB.' }
Pop-Location
scp "$env:TEMP/ti3062-security-web.tgz" admin05@32.193.192.115:~/
scp "$env:TEMP/ti3062-security-bd.tgz" bd-05:~/
```

El alias `bd-05` debe ser tu acceso privado **ya autorizado** hacia `admin05@10.5.2.90`. Si solo está autorizado el salto interactivo, no habilites forwarding ni copies claves privadas: en Windows, imprime `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:TEMP/ti3062-security-bd.tgz"))`; en BD-05, ejecuta `base64 -d > ~/ti3062-security-bd.tgz`, pega esa línea y finaliza con **Ctrl+D**. Solo WEB lleva dependencias JavaScript. Ningún paquete contiene secretos ni inventarios.

Genera **tres** secretos distintos fuera de la grabación; no los incluyas en Git ni en argumentos de procesos. Por ejemplo, en PowerShell:

```powershell
function New-Ti3062Secret {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
$sqlSecret = New-Ti3062Secret
$originSecret = New-Ti3062Secret
$viewerSecret = New-Ti3062Secret
```

El secreto SQL se usa en BD y WEB; el de origen se usa en WEB y Pages; el del lector se configura en Pages y se introduce en el cuadro de autenticación del navegador. Copia los valores usando tu gestor de secretos habitual, sin mostrarlos en el video.

## 2. BD-05 — instalar el recolector

**Primero, solo lectura**:

```bash
hostname -s
ip -4 -br addr show scope global
ip route get 10.5.1.146
systemctl is-active mysql ssh ufw auditd cron
sudo ufw status verbose
sudo mysql --protocol=SOCKET -u root -Nse 'SELECT VERSION(), @@bind_address, @@port, @@socket, @@datadir, @@ssl_ca, @@ssl_cert;'
sudo mysql --protocol=SOCKET -u root -e "SHOW GRANTS FOR 'hydrosense_app'@'10.5.1.146';"
findmnt --mountpoint /respaldos -o SOURCE,FSTYPE,TARGET
```

Inspecciona solo el **certificado público servidor**: `sudo openssl x509 -in <certificado-publico-mysql> -noout -dates -subject -issuer -ext subjectAltName`. Si `@@ssl_cert` es relativo, se resuelve bajo `@@datadir`. No leas `ssl_key`. Si falta un nombre DNS verificable o no tienes su CA, **no instales todavía**. No cambies el TLS de HydroSense para esta integración. Completa también la verificación TLS desde WEB-05 más abajo antes de ejecutar el instalador de cualquiera de las instancias.

```bash
deploy_dir=$(mktemp -d "$HOME/ti3062-security-bd.XXXXXX")
tar -xzf "$HOME/ti3062-security-bd.tgz" -C "$deploy_dir"
sudo bash "$deploy_dir/install.sh" bd 10.5.1.146
```

Pega `$sqlSecret` cuando se solicite. Si `@@socket` no es `/var/run/mysqld/mysqld.sock`, usa `sudo env HSL_MYSQL_SOCKET='<socket-real>' bash "$deploy_dir/install.sh" bd 10.5.1.146`; el instalador conserva ese valor. Si ya existe una cuenta `ti3062_report`, el instalador se detiene sin rotarla. Opcional en ambas instancias: configura `HSL_SSH_ADMIN_USER=admin05` y `HSL_SSH_ADMIN_IP` con el primer campo de `$SSH_CONNECTION` de la sesión que quieras evaluar en `/etc/ti3062-security-collect.env`. Eso no altera las reglas SSH. Comprueba los relojes en ambos hosts.

```bash
sudo systemctl is-active ti3062-security-collect.timer
sudo mysql -Nse "SELECT JSON_UNQUOTE(JSON_EXTRACT(payload,'$.startedAt')) FROM ti3062_security.snapshot WHERE id=1"
sudo mysql -e "SHOW GRANTS FOR 'ti3062_report'@'10.5.1.146'; SHOW GRANTS FOR 'hydrosense_app'@'10.5.1.146';"
```

## 3. WEB-05 — instalar y activar la API

**Antes de instalar en BD o WEB**, comprueba el entorno desde WEB-05:

```bash
hostname -s
ip -4 -br addr show scope global
ip route get 10.5.2.90
systemctl is-active hydrosense-lite nginx ssh ufw auditd cron
sudo ufw status verbose
sudo ss -H -ltn 'sport = :3040'
sudo nginx -T 2>&1 | grep -E '^(# configuration file /etc/nginx/sites-|[[:space:]]*(listen[[:space:]]+443|server_name|ssl_certificate[[:space:]]|proxy_pass[[:space:]]+http://127\.0\.0\.1:3000))'
sudo awk -F= '$1 ~ /^(DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_TLS_CA_FILE)$/ {print}' /etc/hydrosense-lite.env
curl --silent --show-error --connect-to 32.193.192.115:443:127.0.0.1:443 --output /dev/null --write-out '%{http_code}\n' https://32.193.192.115/login
```

Confirma el `200` de HydroSense con TLS válido, origen local `127.0.0.1:3000` y puerto 3040 libre. La CA del HydroSense existente sirve como referencia; **no edites su entorno ni sus certificados**. Para la integración nueva, copia únicamente la CA pública verificada a un directorio legible por el servicio (no copies una clave privada):

```bash
sudo install -d -m 0755 /etc/ti3062-security
sudo install -m 0644 '<ruta-real-ca-publica-mysql>' /etc/ti3062-security/mysql-ca.pem
db_dns='<DNS-del-SAN-publico-de-MySQL>'
openssl s_client -starttls mysql -connect 10.5.2.90:3306 -servername "$db_dns" -verify_hostname "$db_dns" \
  -verify_return_error -CAfile /etc/ti3062-security/mysql-ca.pem </dev/null
```

Si falla la cadena o el nombre de MySQL, **detén el despliegue**, sin bajar la seguridad ni cambiar el servicio existente. Tras verificar, instala primero en BD-05 y luego ejecuta:

```bash
deploy_dir=$(mktemp -d "$HOME/ti3062-security-web.XXXXXX")
tar -xzf "$HOME/ti3062-security-web.tgz" -C "$deploy_dir"
sudo bash "$deploy_dir/install.sh" web
sudoedit /etc/ti3062-security-api.env
```

Contenido del archivo, sustituyendo todos los marcadores por datos reales:

```dotenv
HSL_DB_HOST=<DNS_DEL_CERTIFICADO_MYSQL_VERIFICADO>
HSL_DB_CA_FILE=/etc/ti3062-security/mysql-ca.pem
HSL_DB_PASSWORD=<SQL_SECRET>
HSL_ORIGIN_TOKEN=<ORIGIN_SECRET>
HSL_WEB_INSTANCE_ID=<ID_I_DE_WEB_05>
HSL_BD_INSTANCE_ID=<ID_I_DE_BD_05>
HSL_AWS_REGION=us-east-1
HSL_AWS_CLI=/usr/local/bin/aws
```

La API conecta directamente a `10.5.2.90:3306`; `HSL_DB_HOST` solo se usa para SNI y verificación TLS. No se modifica DNS, `/etc/hosts`, ni los permisos `0750` de `/opt/hydrosense-lite`. En la copia independiente de dependencias se aplican permisos `0755` a directorios y `0644` a archivos, también en actualizaciones. La ruta de AWS CLI debe coincidir con `command -v aws` si está instalado.

Haz una copia del sitio **activo** identificado arriba, sin sobrescribir una copia anterior. Según el instalador del repositorio: `sudo cp -an /etc/nginx/sites-available/hydrosense-lite /etc/nginx/sites-available/hydrosense-lite.pre-ti3062-security`. Edita el sitio activo con `sudoedit` y añade **solo dentro del `server` HTTPS**, sin cambiar la ubicación `/`:

```nginx
include /etc/nginx/snippets/ti3062-security.conf;
```

```bash
sudo chown root:root /etc/ti3062-security-api.env
sudo chmod 600 /etc/ti3062-security-api.env
sudo systemctl enable --now ti3062-security-api.service
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl is-active ti3062-security-api ti3062-security-collect.timer
curl --silent --output /dev/null --write-out '%{http_code}\n' http://127.0.0.1:3040/internal/infra-status
curl --silent --show-error --connect-to 32.193.192.115:443:127.0.0.1:443 --output /dev/null --write-out '%{http_code}\n' https://32.193.192.115/internal/infra-status
curl --silent --show-error --connect-to 32.193.192.115:443:127.0.0.1:443 --output /dev/null --write-out '%{http_code}\n' https://32.193.192.115/login
```

Los tres `curl` deben devolver **401, 401 y 200**, respectivamente. `--connect-to` evita depender de que la instancia pueda alcanzar su propia Elastic IP: no omite la validación del certificado. Desde Windows, verifica por separado `curl.exe -sS -o NUL -w '%{http_code}' https://32.193.192.115/login` (200) y la misma prueba con `/internal/infra-status` (401) sin `--connect-to`. Si `nginx -t` falla **no recargues**: restaura el sitio desde su copia. Si actualizas la API ya activa, aplica `sudo systemctl restart ti3062-security-api`. No modifiques el firewall ni abras el puerto 3040. Si la API falla, revisa `sudo journalctl -u ti3062-security-api -u ti3062-security-collect -n 30 --no-pager`.

### AWS IAM, antes de la demostración

En WEB-05, comprueba la ruta con `aws --version`; instala [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) desde la distribución oficial si no está. Usa un perfil de instancia de WEB-05 con la [política de lectura](./iam-read-only.json): solo `DescribeInstances` y `DescribeSecurityGroupRules`, región `us-east-1`. No crees claves de acceso. La política usa `Resource: "*"` porque estas operaciones Describe no soportan restricción por ARN; el recolector sí limita la consulta a las dos instancias configuradas y los grupos realmente asociados. Si la cuenta AWS Academy impide asociar el perfil o no autoriza las operaciones, el PDF muestra la limitación real de IAM y no inventa reglas; las fuentes OS y MySQL siguen siendo independientes. Si es importante verificar inmediatamente una modificación de Security Groups, ten en cuenta la consistencia eventual de EC2 y repite el PDF tras comprobar que Describe ya refleja el cambio.

## 4. Windows / Cloudflare Pages — publicar con Functions

1. En el proyecto Pages existente, configura el **directorio raíz** `sistema-gestion`, **comando** `npm run build`, **salida** `dist` y Node 22 o superior. El despliegue debe incluir [`functions/api/seguridad.js`](../../sistema-gestion/functions/api/seguridad.js); **arrastrar solo `dist` no publica Functions**.
2. En **Settings → Variables and secrets** del entorno **Production**, agrega:

   | Nombre | Tipo | Valor |
   | --- | --- | --- |
   | `INFRA_ORIGIN` | Variable | Origen HTTPS de WEB-05 **por nombre DNS**, sin ruta. Workers no admite direcciones IP literales en `fetch()`, aunque el certificado de la IP sea válido. Véase [configurar el origen DNS](#origen-https-por-dns-y-diagnóstico). |
   | `INFRA_ORIGIN_TOKEN` | Secreto cifrado | `$originSecret`, idéntico al configurado en WEB-05. |
   | `INFRA_VIEW_SECRET` | Secreto cifrado | `$viewerSecret`, distinto del secreto de origen. |

3. Si el proyecto tiene integración Git, publica el commit en la rama de producción y revisa el despliegue de Pages. Si el proyecto usa **Direct Upload**, desde `sistema-gestion` corre `npm ci`, `npm run build` y, usando tu sesión CLI de Cloudflare, `npx wrangler pages deploy dist --project-name ti3062-05 --branch main`. Ejecutarlo desde ese directorio permite que Wrangler encuentre `functions/`. Usa la rama de producción configurada si no se llama `main`.
4. Desde Windows, `curl.exe -sS -o NUL -w '%{http_code}' https://ti3062-05.pages.dev/api/seguridad` sin credenciales debe dar **401**. Un 503 indica falta de configuración; un 200 anónimo no es aceptable. **Desactiva la extensión 1.0.1 anterior** si sigue instalada; interceptaba el botón. Recarga Documento técnico. Pulsa **Autenticar consulta de seguridad**, ingresa usuario `informe` y el secreto de lector en el cuadro HTTPS. Tras ver la confirmación, cierra esa pestaña y pulsa **Generar PDF**. No se envían ni guardan secretos en el código JavaScript. El MFA y las restricciones SSH no cambian.

## 5. Prueba real para la defensa

1. Genera el PDF base y verifica `WEB-05`, `BD-05` y `AWS EC2` en **Estado actual de la seguridad de la infraestructura**. Comprueba que la consulta indique **Actualizado** en la fuente que vas a modificar.
2. Por SSH, en la instancia elegida, usa nombres nuevos y exclusivos para la prueba:

   ```bash
   getent group demo_ti3062
   getent passwd demo_ti3062
   # Solo si no existe ninguno de los dos:
   sudo groupadd demo_ti3062
   sudo useradd -M --gid demo_ti3062 --shell /usr/sbin/nologin demo_ti3062
   getent passwd demo_ti3062
   getent group demo_ti3062
   id demo_ti3062
   ```

3. Pulsa **Generar PDF** y busca `demo_ti3062` en usuarios y grupos de esa instancia. Debe figurar como grupo primario, sin pertenencia administrativa. Elimina solo estos objetos de prueba (`sudo userdel demo_ti3062 && sudo groupdel demo_ti3062`) y genera otro PDF; ambos deben desaparecer. Si una fuente no se actualiza en ese intento, muestra el error en vez de la prueba como exitosa.
4. Para UFW, confirma que está activo, que la regla de prueba no existe y que el puerto está libre. Solo tras autorizarla, usa una **denegación** de ensayo que no afecte SSH ni MySQL:

   ```bash
   sudo ufw status numbered
   sudo ss -H -ltn 'sport = :65000'
   sudo ufw deny in from 192.0.2.254 to any port 65000 proto tcp
   sudo ufw status verbose
   # Genera un PDF y comprueba la regla con una captura posterior a la solicitud.
   sudo ufw delete deny in from 192.0.2.254 to any port 65000 proto tcp
   sudo ufw status verbose
   # Genera otro PDF y verifica que desapareció.
   ```

   La dirección es reservada para documentación. No abras puertos ni cambies la política por defecto. Si UFW está inactivo, el informe debe mostrarlo; no lo actives solo para esta demostración.

## Reversión si afecta al sitio

En WEB-05, restaura el archivo de sitio que respaldaste (ejemplo para la ruta documentada) y prueba antes de recargar:

```bash
sudo cp -a /etc/nginx/sites-available/hydrosense-lite.pre-ti3062-security /etc/nginx/sites-available/hydrosense-lite
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl disable --now ti3062-security-api.service ti3062-security-collect.timer
```

En BD-05, `sudo systemctl disable --now ti3062-security-collect.timer` detiene nuevas capturas. No reinicies MySQL ni HydroSense. Deja la tabla y la cuenta dedicadas intactas hasta decidir su retirada; no borres la base `ti3062_05` ni modifiques `hydrosense_app`. En Pages puedes revertir al despliegue anterior desde su historial. Verifica de nuevo el `200` de `/login` y la operación normal de HydroSense.

## Origen HTTPS por DNS y diagnóstico

La [restricción de subsolicitudes a IP literales](https://developers.cloudflare.com/workers/platform/known-issues/#fetch-to-ip-addresses) se aplica también a Pages Functions. Un `401` directo en `https://32.193.192.115/internal/infra-status` acredita que el cliente usado alcanzó WEB-05, no que Workers admita esa URL. El certificado de la IP no sustituye al certificado del nombre DNS.

La corrección más rápida es reaprovechar un nombre público y un certificado que ya controles. `resolveOverride` no convierte una IP literal en un origen válido. Si ya cuentas con [un Cloudflare Tunnel administrado](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/cloudflared-parameters/origin-parameters/) para WEB-05, también puedes usar un nombre publicado por ese túnel, manteniendo **HTTPS y validación del certificado hacia Nginx** y el token de la API. No es necesario instalar un túnel para el camino DNS directo.

1. En un dominio que controles, crea un registro **A, Solo DNS** para el subdominio elegido (por ejemplo `infra.tudominio.cl`) hacia `32.193.192.115`, si sigue siendo la Elastic IP de WEB-05. Alternativamente, reutiliza un nombre público bajo tu control que ya resuelva a esa IP y tenga certificado válido. No apuntes `INFRA_ORIGIN` al propio `pages.dev`.
2. En WEB-05, revisa `sudo certbot certificates`. Si no tienes un certificado válido para ese nombre, una vez propagado el registro, usa `sudo certbot certonly --nginx -d "$origin_host"` con `origin_host` igual al nombre creado, si ya están disponibles el autenticador Nginx y el reto HTTP-01 por el puerto 80. Si no, usa DNS-01 con tu proveedor DNS; no cambies el firewall para pasar el reto. Usa las rutas del certificado que reporte Certbot, no las del certificado de la IP.
3. Crea un `server` de Nginx separado en HTTPS para ese nombre. No sustituyas el vhost de HydroSense ni marques el nuevo como `default_server`. Configura `server_name` con el nombre elegido, `ssl_certificate` y `ssl_certificate_key` con sus rutas, e incluye `include /etc/nginx/snippets/ti3062-security.conf;`. Para no servir HydroSense en ese subdominio, añade `location / { return 404; }`; la ubicación exacta de la API tiene prioridad. Usa el patrón habitual `sites-available`/`sites-enabled` y aplica solo tras `sudo nginx -t`, mediante `sudo systemctl reload nginx`.

   Por ejemplo, en `/etc/nginx/sites-available/ti3062-origen` (sustituye el nombre y confirma las rutas con Certbot):

   ```nginx
   server {
       listen 443 ssl;
       server_name infra.tudominio.cl;
       ssl_certificate /etc/letsencrypt/live/infra.tudominio.cl/fullchain.pem;
       ssl_certificate_key /etc/letsencrypt/live/infra.tudominio.cl/privkey.pem;
       ssl_protocols TLSv1.2 TLSv1.3;
       add_header Strict-Transport-Security "max-age=31536000" always;
       include /etc/nginx/snippets/ti3062-security.conf;
       location / { return 404; }
   }
   ```

   Habilita el archivo nuevo con `sudo ln -s /etc/nginx/sites-available/ti3062-origen /etc/nginx/sites-enabled/ti3062-origen` y ejecuta `sudo nginx -t && sudo systemctl reload nginx`. No edites el sitio original para añadir el nombre al certificado de la IP.
4. Desde Windows, prueba `curl.exe -sS -i https://<nombre-elegido>/internal/infra-status` **sin** `-k` ni credenciales. Debe verificar TLS y devolver `401` en JSON. Cambia **solo** `INFRA_ORIGIN` en **Pages → Production** a `https://<nombre-elegido>` y vuelve a desplegar si el cambio de variable no se aplica al despliegue activo. No hace falta rotar secretos, reinstalar recolectores ni modificar IAM para corregir esta comunicación.
5. Tras autenticar el informe, abre `/api/seguridad?diagnostico=1` en el mismo navegador. Esta prueba hace la consulta real pero devuelve solo `code`, `upstreamStatus` y tiempo si hay éxito, nunca el inventario. `ORIGIN_OK`/`200` permite continuar con **Generar PDF**. Si falla, `ORIGIN_IP_LITERAL` señala la configuración de origen; `ORIGIN_UNAUTHORIZED` el `401` del origen; `ORIGIN_REDIRECT` un salto bloqueado sin reenviar el token; `ORIGIN_TLS_HANDSHAKE`/`ORIGIN_TLS_CERTIFICATE` indican un error explícito reportado por el borde; `ORIGIN_FETCH_FAILED` significa que Workers no recibió HTTP y no ha distinguido DNS, red ni TLS. Para ese último caso, contrasta el DNS/TLS desde fuera y revisa los registros de Pages y Nginx para la hora del intento, sin registrar cabeceras sensibles.
