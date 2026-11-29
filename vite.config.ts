import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readdirSync } from 'node:fs';

// Every gallery/*.html page is a standalone inspection page (art, UI, audio previews).
const galleryPages = Object.fromEntries(
  readdirSync(resolve(__dirname, 'gallery'))
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`gallery_${f.replace('.html', '')}`, resolve(__dirname, 'gallery', f)]),
);

export default defineConfig({
  base: './',
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), ...galleryPages } },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
