import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages sub-paths, Netlify and Vercel alike.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: { manualChunks: { three: ['three'], rapier: ['@dimforge/rapier3d-compat'] } },
    },
  },
  server: { host: true },
});
