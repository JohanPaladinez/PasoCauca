import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@paso/contracts': fileURLToPath(new URL('./shared/contracts.ts', import.meta.url)) },
  },
  server: { port: 3210, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3211' } },
  build: { outDir: 'dist/client', target: 'es2020' },
});
