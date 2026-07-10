import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  // OpenSCAD WASM worker configuration
  worker: {
    format: 'es',
  },
  build: {
    // Split vendor chunks for better caching and smaller initial load
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'three-vendor': ['three', '@react-three/fiber', '@react-three/drei'],
          'ui-vendor': ['framer-motion', 'lucide-react', 'zustand', 'react-hot-toast'],
          'query-vendor': ['@tanstack/react-query'],
          'opencv-vendor': ['opencv-ts'],
          'analytics-vendor': ['posthog-js'],
        },
      },
    },
    // Increase chunk warning limit for WASM-related chunks
    chunkSizeWarningLimit: 1000,
  },
})
