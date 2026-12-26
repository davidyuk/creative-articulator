import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { agyDevProxyPlugin } from './vite-plugins/agyDevProxy';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), agyDevProxyPlugin()],
  worker: {
    format: 'es',
  },
});
