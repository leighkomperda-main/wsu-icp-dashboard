import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base works identically on GitHub Pages (/repo-name/), Vercel, Netlify, and local preview
export default defineConfig({
  base: './',
  plugins: [react()],
});
