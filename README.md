# TI3062-05 — Proyecto Integrador de Seguridad en Infraestructura Cloud y Redes

Documentación académica y aplicaciones del proyecto **HydroSense Lite**.

## URLs reales

- Sistema de gestión: <https://ti3062-05.pages.dev>
- Aplicación desplegada vigente: <https://32.193.192.115> (Elastic IP; IP anteriores conservadas en registros históricos)
- Repositorio: <https://github.com/vidadev127/ti3062-05>
- Autor registrado: Vida Garnica

La aplicación AWS usa VPC-05 en `us-east-1`, con `web-05` en la subred pública y `bd-05` en la subred privada. La documentación declara explícitamente las verificaciones realizadas, las evidencias realmente disponibles y las limitaciones que no tienen captura adjunta.

## Sistema de gestión

Desde `sistema-gestion/`:

```bash
npm install
npm run dev
```

Compilación estática:

```bash
npm run build
```

Pruebas automatizadas:

```bash
npm test
```

La aplicación permite importar y exportar [`data/proyecto-05.json`](./data/proyecto-05.json). Para importar: abrir **Datos/Importar**, seleccionar el JSON y confirmar cuando el sistema muestre que el esquema y las referencias son válidos. La importación conserva las relaciones y las evidencias por ruta `evidencias/...`.

Para generar el informe: importar el JSON, abrir **Informe PDF**, revisar el checklist de las ocho secciones y descargar el PDF. La generación usa [`sistema-gestion/src/reportPdf.js`](./sistema-gestion/src/reportPdf.js); un informe queda como borrador si alguna condición académica del checklist no está respaldada.

### Defensa: estado actual de la base de datos en el PDF

**Una sola vez:** compila con `npm run build:extension` desde [`sistema-gestion/`](./sistema-gestion/) si todavía no tienes el bundle. En `edge://extensions` o `chrome://extensions`, activa **Modo de desarrollador**, elige **Cargar desempaquetada** y selecciona [`sistema-gestion/extension-hydrosense/`](./sistema-gestion/extension-hydrosense/). Recarga [Documento técnico](https://ti3062-05.pages.dev/documento-tecnico) en ese mismo perfil.

1. Inicia sesión normalmente en [HydroSense Lite](https://32.193.192.115/) y registra el departamento.
2. En el sistema de gestión de Pages, pulsa **Generar PDF**. El aviso **Consultando los departamentos de HydroSense Lite…** confirma que la extensión está activa.
3. En **Implementación y evidencias** busca **Estado actual de la base de datos**: tabla de código y nombre, total y fecha/hora de consulta en Chile. Si quieres comparar el antes y el después, descarga un PDF antes y otro después de registrar el departamento.

La consulta es automática **cada vez que pulsas Generar PDF**, no en segundo plano ni mediante archivos JSON. El backend desplegado no ofrece un endpoint JSON autenticado para Pages: el `GET /` existente llama a `listDepartments()` y muestra el resultado en el selector de **Historial**. La extensión lo carga por HTTPS en una pestaña temporal del mismo perfil y lee solo códigos y nombres, sin copiar la sesión ni enviar los datos a Pages. Si la consulta falla, no genera un PDF con datos antiguos; vuelve a iniciar sesión o comprueba la conectividad. No se requieren cambios en AWS ni un redespliegue de Pages.

## HydroSense Lite

Las pruebas de la aplicación se ejecutan desde `hydrosense-lite/`:

```bash
npm install
npm test
npm audit
```

La configuración productiva no se almacena en este repositorio. No incluir contraseñas, claves privadas, cookies, hashes ni secretos TOTP en JSON, capturas o commits.

## Evidencias y alcance

La carpeta [`evidencias/`](./evidencias/) contiene las capturas y documentos realmente disponibles. Las 30 capturas `CIERRE_` están registradas como `EVID-16` a `EVID-45` en [`data/proyecto-05.json`](./data/proyecto-05.json), con indicadores G13-G24, tareas, controles NIST, requerimientos, pruebas, hallazgos y bitácora. Las capturas históricas de estados incompletos se distinguen de las configuraciones definitivas y se conservan para documentar correcciones.

La recuperación del laboratorio del 9 de diciembre de 2026 actualiza el endpoint vigente a `https://32.193.192.115` mediante Elastic IP asignada aproximadamente a las 22:42 (Chile), con certificado Let’s Encrypt válido hasta el 16 de diciembre, Nginx/HTTPS comprobados con HTTP 200, SSH ED25519+TOTP recuperado, LUKS original montado, MySQL/auditd/cron activos, respaldo `ti3062_05_20261210_005855.sql.gz` y tres snapshots al 100 %. P2 queda complementada con Nmap externo sobre WEB-05 (22/80/443 abiertos, 3306 filtrado), correlacionado con la evidencia de aislamiento de BD-05. Las IP públicas anteriores se conservan como información histórica. RNF-08 sigue pendiente: el script respeta el rate limiting y espera 900 segundos tras HTTP 429, pero aún no hay métricas reales.

Antes de incorporarlas se revisaron visualmente las capturas nuevas para evitar secretos, credenciales, claves privadas, cookies, hashes y códigos TOTP. No se modifican recursos AWS desde este repositorio.
