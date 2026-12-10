// 関門 G1 の確認用ページ（gate.html）のビルド。npm run build:gate → apps/web/dist-gate/
// 中身は tools/gate/plugin.ts。base は './'（どの階層に置かれても動く）。

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { gatePlugin } from '../../tools/gate/plugin.ts';

const port = Number(process.env['YORIBI_PORT'] ?? 5184);

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), gatePlugin()],
  server: { port, strictPort: true },
  build: {
    outDir: 'dist-gate',
    emptyOutDir: true,
    rollupOptions: { input: 'gate.html' },
  },
});
