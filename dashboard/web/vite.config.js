import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In Docker dev mode the backend is reachable at its service name;
// on host dev it's localhost:3000. BACKEND_URL lets the compose file
// or shell override this without editing source.
const backendURL = process.env.BACKEND_URL || 'http://localhost:3000'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': backendURL,
      '/ws': {
        target: backendURL,
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
