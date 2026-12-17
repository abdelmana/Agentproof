import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// En développement, l'API FastAPI tourne sur :8765 (python -m portal).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8765',
      '/media': 'http://127.0.0.1:8765',
    },
  },
})
