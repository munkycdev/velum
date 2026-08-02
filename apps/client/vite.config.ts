import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The app loads from disk inside the Tauri webview; payload size is not the
  // constraint, cold-launch time is. Keep the bundle single-pass and simple.
  build: { target: 'es2023', sourcemap: true },
  server: { port: 5173, strictPort: true },
  clearScreen: false,
});
