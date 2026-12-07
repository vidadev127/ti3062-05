# Validación del prototipo

Base de trabajo: commit 4a9632c de ti3062-05. Cambio aislado en hydrosense-lite/. Sin push ni despliegue.

- Pruebas HTTP de inicio/cierre de sesión, perfiles, formularios, filtros, totales y validaciones contra un repositorio de prueba.
- Pruebas del adaptador: escritura SQL parametrizada y filtros coherentes en historial/resumen.
- sql/schema.sql se aplicó en MariaDB 11.8.9 en modo de mantenimiento local, con una inserción de prueba en las tablas relacionadas.
- En este entorno, MariaDB no pudo iniciar como servicio por una restricción al crear el socket Unix. Por ello no se verificó en conjunto la ruta navegador → Node → base SQL activa, y no existe evidencia P1 de AWS.
- Para cerrar esta comprobación, arranca MySQL/MariaDB y la aplicación siguiendo README.md. Además de la demostración manual, scripts/smoke-db.mjs usa dos cuentas de prueba ya creadas y comprueba el flujo HTTP contra el servicio activo. Lee SMOKE_URL, SMOKE_ADMIN_PASSWORD y SMOKE_VIEWER_PASSWORD del entorno; usa claves de prueba. Crea un departamento y dos lecturas de prueba en cada ejecución, así que úsalo únicamente en una base de prueba.
