import {defineConfig} from 'vite';

export default defineConfig({
  // relative paths: works from any folder, for ex GitHub Pages
  base: './',
  // dwv starts its decoder workers with urls relative to its own file
  // its CommonJS dependency must still be converted for the dev server
  optimizeDeps: {exclude: ['dwv'], include: ['dwv > magic-wand-tool']},
  worker: {format: 'es'},
  build: {chunkSizeWarningLimit: 2000},
  server: {host: '127.0.0.1', port: 5173, open: true}
});
