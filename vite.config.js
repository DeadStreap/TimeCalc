import { defineConfig } from 'vite';

// Официальные API СПб подписаны Russian Trusted CA, которому не доверяют
// публичные браузеры. Прокси нужен только для `npm run dev`: в проде браузер
// обращается к API напрямую (см. src/config.js).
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
  test: {
    environment: 'node',
  },
});
