import { defineConfig } from 'vite';

// Relative base so the build works from any sub-path (GitHub Pages serves it from /1AM/).
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
});
