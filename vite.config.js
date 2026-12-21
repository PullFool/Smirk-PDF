import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './', // NW.js loads dist/index.html from disk
  // pdf.js alone is ~1.4 MB; the app loads from disk, so big chunks are fine.
  build: { outDir: 'dist', target: 'chrome126', sourcemap: false, chunkSizeWarningLimit: 2000 },
  server: { port: 5175 },
});
