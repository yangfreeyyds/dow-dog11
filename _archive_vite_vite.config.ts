import { defineConfig } from 'vite';

// 前后端分离：前端产物是纯静态文件；/api 由 server/index.mjs 提供。
// 开发时 Vite 代理到后端，生产时后端同源托管 dist/，两端调用同一套接口。
export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: { outDir: 'dist', sourcemap: false, target: 'es2020' },
});
