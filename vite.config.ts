import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` → build normal para Vercel (dist/ con archivos separados).
// `npm run build:artifact` → un solo HTML para la vista previa en Claude.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'artifact' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'artifact' ? { assetsInlineLimit: 100000000, outDir: 'dist-artifact' } : { outDir: 'dist', rollupOptions: { input: { main: 'index.html', legado: 'legado.html' } } },
  define: { __APP_ENV__: JSON.stringify(process.env.VERCEL_ENV || (mode === 'artifact' ? 'artifact' : 'local')) },
}));
