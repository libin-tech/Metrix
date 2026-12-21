import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  build: { outDir: 'dist/web' },
  resolve: { dedupe: ['vue', 'vue-router', 'vue-i18n'] },
  server: {
    port: 5173,
    // Keep the local database, keys and server files outside Vite's served paths.
    fs: { allow: ['index.html', 'package.json', 'src', 'public', 'shared', 'node_modules'] },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        ws: true,
      },
    },
  },
})
