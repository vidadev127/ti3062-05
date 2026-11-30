# TI3062-05 — Proyecto Integrador de Seguridad en Infraestructura Cloud y Redes

Proyecto académico para la asignatura **TI3062, Gestión de Seguridad de la Información**. El repositorio contempla dos aplicaciones independientes:

- **Sistema de gestión:** frontend para organizar la planificación y el informe técnico de la evaluación.
- **HydroSense Lite:** aplicación de registro y consulta de consumo hídrico, prevista para un despliegue posterior en AWS.

## Estado de esta fase

Se implementa la navegación, un modelo versionado, persistencia local IndexedDB, importación/exportación JSON y un Dashboard con indicadores calculados desde los registros. Las vistas de módulos siguen como estados vacíos y no contienen resultados, evidencias u otras conclusiones inventadas. HydroSense Lite, AWS, Cloudflare Pages, formularios completos y generación de PDF quedan para fases posteriores.

## Aplicaciones

### Sistema de gestión

Aplicación frontend independiente en `sistema-gestion/`, construida con React, Vite y JavaScript. Incluye Bootstrap, React Router y Lucide React. No requiere backend para cargar la interfaz y está preparada para compilarse como sitio estático.

Para ejecutar localmente, desde la raíz del repositorio:

```bash
cd sistema-gestion
npm install
npm run dev
```

Vite mostrará la dirección local en la terminal (normalmente `http://localhost:5173`). Para generar la compilación estática:

```bash
npm run build
```

Para previsualizar esa compilación:

```bash
npm run preview
```

### HydroSense Lite

La carpeta `hydrosense-lite/` queda reservada para una aplicación independiente que se desarrollará y desplegará en una fase futura. No se implementa en esta fase.

## Estructura inicial

```text
.
├── sistema-gestion/   # Aplicación web de gestión
├── hydrosense-lite/   # Aplicación futura de consumo hídrico
├── data/              # Datos del proyecto (sin datos inventados)
├── evidencias/        # Evidencias verificables de la evaluación
└── infraestructura/   # Material de infraestructura para fases futuras
```

No se han configurado recursos cloud ni se han agregado evidencias o resultados de evaluación.

## Persistencia y transferencia de datos

El sistema utiliza IndexedDB mediante el servicio centralizado `sistema-gestion/src/data/projectStore.js`. El esquema versionado y los cálculos del Dashboard se encuentran en `sistema-gestion/src/data/projectModel.js`. La aplicación importa y exporta el proyecto completo como `proyecto-05.json`; la importación valida el esquema antes de pedir confirmación.

Ejecuta las pruebas del modelo y la persistencia con `npm test` desde `sistema-gestion/`.
