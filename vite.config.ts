import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';
import path from 'node:path';

const isPagesBuild = process.env.GITHUB_PAGES === 'true';

export default defineConfig(
  isPagesBuild
    ? {
        root: path.resolve(import.meta.dirname, 'src/client'),
        publicDir: path.resolve(import.meta.dirname, 'public'),
        base: '/prismline-devvit/',
        plugins: [react(), tailwind()],
        build: {
          outDir: path.resolve(import.meta.dirname, 'dist-pages'),
          emptyOutDir: true,
          rollupOptions: {
            input: {
              main: path.resolve(import.meta.dirname, 'src/client/index.html'),
              splash: path.resolve(import.meta.dirname, 'src/client/splash.html'),
              game: path.resolve(import.meta.dirname, 'src/client/game.html'),
            },
          },
        },
      }
    : {
        plugins: [react(), tailwind(), devvit()],
      }
);
