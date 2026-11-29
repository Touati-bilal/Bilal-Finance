import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base keeps the build working on Vercel, GitHub Pages and any subpath.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173 },
})
