import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  // GitHub Pages serves this project from /shad-hosh/, not the domain root.
  // Vite uses this prefix for generated JS, CSS, and public assets.
  base: '/shad-hosh/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Function form: the object form missed `react-dom/client`, leaving ~190 KB of React inside the
        // app entry chunk so every app update re-downloaded the whole runtime. Stable library chunks
        // stay cached across deployments (important on slow connections). react+react-dom share a
        // chunk on purpose: react-router and lucide depend on it, never the other way round.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\\/(react|react-dom|scheduler)\\//.test(id)) return 'react';
          if (/node_modules\\/(react-router|react-router-dom|cookie|set-cookie-parser)\\//.test(id)) {
            return 'vendor';
          }
          if (id.includes('node_modules/lucide-react')) return 'icons';
          return undefined;
        },
      },
    },
  },
});
