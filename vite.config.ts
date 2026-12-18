import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a']);

/** Exposes GET /api/music/list in dev so any .mp3 dropped into public/music/ auto-appears in HearthSync PC! */
function backendMusicPlugin(): Plugin {
  return {
    name: 'hb-backend-music-api',
    configureServer(server) {
      server.middlewares.use('/api/music/list', (_req, res) => {
        const musicDir = path.resolve(process.cwd(), 'public', 'music');
        try {
          if (!fs.existsSync(musicDir)) fs.mkdirSync(musicDir, { recursive: true });
          const files = fs
            .readdirSync(musicDir)
            .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()))
            .map((filename) => {
              const stat = fs.statSync(path.join(musicDir, filename));
              return {
                filename,
                url: `/music/${encodeURIComponent(filename)}`,
                sizeBytes: stat.size,
              };
            });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ files }));
        } catch {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ files: [] }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), backendMusicPlugin()],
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
