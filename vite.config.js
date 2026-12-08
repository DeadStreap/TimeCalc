import { defineConfig } from 'vite';

// Официальные API СПб используют Russian Trusted Root CA. В проде запросы
// проксируют функции в api/ с закреплённым корнем, а локально - Vite.
const proxy = {
  '/api/transport': {
    target: 'https://transport.orgp.spb.ru',
    changeOrigin: true,
    secure: false,
    rewrite: (path) => path.replace(/^\/api\/transport/, '/transit-api-otp'),
  },
  '/api/placium': {
    target: 'https://nts-admin.orgp.spb.ru',
    changeOrigin: true,
    secure: false,
  },
};

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  test: {
    environment: 'node',
  },
});
