# HydroSense Lite · TI3062-05

Aplicación web del caso: registro manual de consumo hídrico para un edificio. Es independiente de `sistema-gestion/`, de Cloudflare Pages y del HydroSense del proyecto de título. No usa sensores, machine learning ni datos fijos.

## Qué ya hace

- **RF-01:** inicio/cierre de sesión individual. Contraseñas almacenadas como derivaciones scrypt, con sal diferente por usuario.
- **RF-02:** el perfil `admin` registra y consulta; `consulta` solo puede leer. El servidor controla los permisos de escritura.
- **RF-03 / RF-04:** formulario de departamentos con código único y formulario de lecturas con fecha y litros, asociados al departamento.
- **RF-05 / RF-06:** historial filtrable por departamento y rango de fechas, y totales por departamento para todo ese filtro. La tabla muestra las últimas 100 lecturas del resultado.
- Tres tablas en MySQL/MariaDB: `app_users`, `departments` y `readings`. Claves foráneas entre lecturas, departamento y autor. SQL parametrizado.
- Sin datos precargados. Un administrador crea los departamentos; luego agrega las lecturas.

## Arranque local

1. Requisitos: Node.js 22 o superior y una instancia **de prueba** de MySQL 8 / MariaDB. No uses la base original de HydroSense.
2. En el cliente SQL de la nueva instancia, importa `sql/schema.sql` como administrador. La base se llama **ti3062_05**. Por ejemplo, en Bash: `mysql -u root -p < sql/schema.sql`. En PowerShell, abre primero el cliente e importa el archivo con su comando `SOURCE`.
3. Crea un usuario SQL para el proceso web. Otórgale únicamente los permisos de `sql/runtime-privileges.example.sql`. La dirección de origen debe ser la privada exacta de `web-05` en AWS; para una prueba en el mismo equipo, usa la dirección de loopback que reconozca tu motor SQL. No uses root, `%` ni `GRANT ALL` para la aplicación.
4. Copia `.env.example` a `.env` y completa los datos del usuario SQL de ejecución. No publiques ese archivo. En Bash: `cp .env.example .env`. En PowerShell: `Copy-Item .env.example .env`.
5. Ejecuta `npm ci`. Antes de iniciar, crea dos cuentas de aplicación. Ejecuta el comando con un usuario SQL de aprovisionamiento distinto, que tenga permiso para insertar en `app_users`. Las variables de entorno ya definidas se anteponen al archivo `.env`.

Ejemplo Bash para una cuenta de aplicación de administración, sin poner las contraseñas en el historial ni en Git. Usa credenciales SQL autorizadas en tu base de prueba:

```bash
read -r -p 'Usuario SQL de aprovisionamiento: ' DB_PROVISION_USER
read -r -s -p 'Clave SQL de aprovisionamiento: ' DB_PROVISION_PASSWORD; printf '\n'
read -r -s -p 'Nueva contraseña para admin05 (mín. 12 caracteres): ' APP_PASS; printf '\n'
printf '%s\n' "$APP_PASS" | DB_USER="$DB_PROVISION_USER" DB_PASSWORD="$DB_PROVISION_PASSWORD" npm run create-user -- admin05 admin
unset APP_PASS DB_PROVISION_PASSWORD DB_PROVISION_USER
```

En PowerShell 7, usa una terminal nueva para el aprovisionamiento:

```powershell
$env:DB_USER = Read-Host 'Usuario SQL de aprovisionamiento'
$env:DB_PASSWORD = Read-Host 'Clave SQL de aprovisionamiento' -MaskInput
Read-Host 'Contraseña nueva para admin05' -MaskInput | npm.cmd run create-user -- admin05 admin
Read-Host 'Contraseña nueva para consulta05' -MaskInput | npm.cmd run create-user -- consulta05 consulta
Remove-Item Env:DB_USER, Env:DB_PASSWORD
```

Usa contraseñas distintas. En Bash, repite el ejemplo anterior para `consulta05 consulta`. El proceso web no crea cuentas ni cambia roles.

6. Ejecuta `npm run dev` y abre **http://127.0.0.1:3000**. Para Windows donde PowerShell bloquee el lanzador, usa `npm.cmd` en lugar de `npm`.
6. Demostración: entra con admin, registra un departamento de prueba, guarda una lectura de **123,50 L**, recarga y filtra por ese departamento y rango. Cierra sesión. Entra con el perfil consulta: tiene historial y totales, pero no escritura.
7. `npm test` corre pruebas HTTP con un repositorio en memoria y comprueba el adaptador SQL con un cliente de prueba. No reemplaza las pruebas de la infraestructura del ramo.

## Despliegue posterior en la cuenta TI3062

- `web-05`: ejecuta Node como un usuario no privilegiado; establece `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3000` y credenciales a través de un archivo de entorno fuera del repositorio. `npm start` lee el entorno del proceso; no carga `.env` automáticamente.
- Pon un proxy HTTPS **en el mismo equipo**, con certificado válido. Haz que sobrescriba `X-Forwarded-Proto` con el protocolo real; no reenvíes un valor aportado por el cliente. No abras el puerto 3000 al exterior. El proceso en modo producción rechaza HTTP y emite cookies seguras detrás del proxy.
- `bd-05`: DB_HOST apunta al nombre privado o IP privada de la BD. La base se mantiene en la red privada; los permisos SQL por usuario son adicionales a las reglas de red y firewall. Si habilitas TLS entre la app y la BD, provee una CA autorizada en `DB_TLS_CA_FILE` y un nombre de servidor que figure en el certificado.
- No copies ejemplos de credenciales o del navegador a la bitácora. Captura cambios y comprobaciones con datos de demostración sin secretos.
- Las sesiones se conservan **en memoria**, para una única instancia; reiniciar el servicio cierra las sesiones. Adecuado para el MVP individual, no para un despliegue con varias réplicas.

**Pendiente fuera del MVP:** AWS Academy, HTTPS real con su dominio/certificado, red y hardening de Ubuntu, LUKS en el respaldo, restauración, snapshots, evidencia P1–P4, y documentación/PDF del sistema de gestión.
