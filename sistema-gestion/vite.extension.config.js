import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'extension-hydrosense/dist',
    lib: { entry: 'extension-hydrosense/pages.js', name: 'HydroSensePdf', formats: ['iife'], fileName: () => 'pages.js' },
  },
})
