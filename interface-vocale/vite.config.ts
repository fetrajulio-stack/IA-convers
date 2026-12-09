import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Le navigateur appelle /webhook/... sur la même adresse que l'interface,
// et Vite transmet à n8n : pas de souci de CORS.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const n8n = env.N8N_URL || 'http://localhost:5678';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/webhook': { target: n8n, changeOrigin: true },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        '/webhook': { target: n8n, changeOrigin: true },
      },
    },
  };
});
