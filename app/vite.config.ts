import { defineConfig } from 'vite';

// The site lives at /holdout/ on GitHub Pages: the front page in docs/, this app in docs/app/.
export default defineConfig({
  base: './',
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: { outDir: '../docs/app', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 6000 },
  worker: { format: 'es' },
});
