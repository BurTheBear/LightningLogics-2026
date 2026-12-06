import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: '/simulator/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@examples': fileURLToPath(new URL('../../examples', import.meta.url)) } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' }, fs: { allow: ['../..'] } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
