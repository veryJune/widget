import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleSheet } from './api/sheet.ts';

// 로컬 개발(npm run dev)에서도 /api/sheet 가 동작하도록 붙이는 플러그인.
// Supabase 를 연결하지 않은 로컬 체험 모드에서는 로그인 확인을 건너뜀 (내 컴퓨터에서만).
function devApi(): Plugin {
  return {
    name: 'entrydeck-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/sheet', (req, res) => {
        const local = !process.env.VITE_SUPABASE_URL;
        void handleSheet(req, res, { skipAuth: local });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [react(), tailwindcss(), devApi()],
    server: { port: 5175, host: true },
    test: { environment: 'node' },
  };
});
