import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    open: false,
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('@dimforge') || id.includes('@react-three/rapier')) return 'rapier-physics';
          if (id.includes('postprocessing') || id.includes('n8ao')) return 'postprocessing-fx';
          if (id.includes('@react-three/drei') || id.includes('@react-three/fiber')) return 'r3f-drei';
          if (id.includes('three')) return 'three-core';
          if (id.includes('react') || id.includes('zustand') || id.includes('lucide-react')) return 'react-vendor';
        },
      },
    },
  },
});
