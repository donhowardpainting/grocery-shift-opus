import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    // three.js is loaded as its own async chunk after the UI paints
    chunkSizeWarningLimit: 1200,
  },
});
