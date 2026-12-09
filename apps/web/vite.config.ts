import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 並行作業ではポートを YORIBI_PORT（または vite の --port）で変える。
const port = Number(process.env['YORIBI_PORT'] ?? 5173);

export default defineConfig({
  plugins: [react()],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
});
