import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(process.cwd(), '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            minSize: 0,
            includeDependenciesRecursively: false,
            groups: [
              {
                name: 'react-vendor',
                test: (id: string) =>
                  id.includes('node_modules/react/') ||
                  id.includes('node_modules/react-dom/') ||
                  id.includes('node_modules/scheduler/'),
                priority: 40,
              },
              {
                name: 'icons-vendor',
                test: (id: string) => id.includes('node_modules/lucide-react/'),
                priority: 35,
              },
              {
                name: 'firebase-core',
                test: (id: string) =>
                  id.includes('@firebase/app/') ||
                  id.includes('firebase/app/') ||
                  id.includes('@firebase/util/') ||
                  id.includes('@firebase/component/') ||
                  id.includes('@firebase/logger/') ||
                  id.includes('node_modules/idb/') ||
                  id.includes('node_modules/tslib/'),
                priority: 30,
              },
              {
                name: 'firebase-auth',
                test: (id: string) =>
                  id.includes('@firebase/auth/') ||
                  id.includes('firebase/auth/') ||
                  id.includes('utils/firebaseAuth'),
                priority: 20,
              },
              {
                name: 'firebase-firestore',
                test: (id: string) =>
                  id.includes('@firebase/firestore/') ||
                  id.includes('firebase/firestore/') ||
                  id.includes('@firebase/webchannel-wrapper/') ||
                  id.includes('re2js/'),
                priority: 10,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
