import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

// H5 产物部署在管理后台的 /guide/ 目录下，与后端 /api 同源，无需跨域
export default defineConfig({
  base: '/guide/',
  plugins: [uni()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
});
