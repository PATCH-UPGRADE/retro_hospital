import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@simulation': path.resolve(__dirname, 'src/simulation'),
      '@rendering': path.resolve(__dirname, 'src/rendering'),
      '@config': path.resolve(__dirname, 'src/config'),
    },
  },
  server: {
    open: true,
  },
});
