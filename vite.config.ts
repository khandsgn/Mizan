import { resolve } from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        mijozlar: resolve(__dirname, 'mijozlar/index.html'),
        inflyatsiya: resolve(__dirname, 'inflyatsiya/index.html'),
      },
    },
  },
});
