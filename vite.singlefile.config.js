import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Builds a single self-contained HTML file (dist-singlefile/QtegraStudio.html)
// that users can double-click offline from Canvas, Google Drive, USB, or email.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: {
    target: ['es2018', 'chrome70'],
    cssTarget: 'chrome70',
    outDir: 'dist-singlefile',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
