import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { API_PORT = '4000' } = loadEnv(mode, fileURLToPath(new URL('../../', import.meta.url)), 'API_PORT');

  return {
    oxc: { jsx: { runtime: 'automatic' } },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      fs: { allow: [fileURLToPath(new URL('./', import.meta.url))] },
      proxy: { '/api': `http://127.0.0.1:${API_PORT}` },
    },
  };
});
