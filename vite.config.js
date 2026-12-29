import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { hardenCspOnBuild } from './harden-csp.js'
import { seoPrerender } from './seo-prerender.js'

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(Date.now().toString()),
  },
  // DT-215: el CV se inyecta en el HTML servido durante el build. Se lee el
  // JSON aquí, en cada build, para que una actualización del CV viaje sola
  // (es el mismo fichero que sirve de respaldo al frontend, DT-209).
  plugins: [
    react(),
    hardenCspOnBuild,
    seoPrerender(() => JSON.parse(readFileSync('./public/portfolio-data.json', 'utf8'))),
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 700, // Three.js core is ~600KB, lazy-loaded
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'vendor-three';
          if (id.includes('node_modules/react-dom/')) return 'vendor-react';
          if (id.includes('node_modules/react-router-dom/')) return 'vendor-react';
          if (id.includes('node_modules/react/')) return 'vendor-react';
          if (id.includes('node_modules/@tsparticles/') || id.includes('node_modules/tsparticles')) return 'vendor-particles';
          if (id.includes('node_modules/chart.js/') || id.includes('node_modules/react-chartjs-2/')) return 'vendor-charts';
          // Keep the map adapters with Leaflet; otherwise React eagerly imports
          // the lazy map chunk and creates a vendor-react <-> vendor-maps cycle.
          if (id.includes('node_modules/react-leaflet/') || id.includes('node_modules/@react-leaflet/')) return 'vendor-maps';
          if (id.includes('node_modules/leaflet/')) return 'vendor-maps';
        },
      },
    },
  },
})
