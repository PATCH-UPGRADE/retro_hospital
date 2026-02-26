import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@simulation': path.resolve(__dirname, 'src/simulation'),
      '@rendering': path.resolve(__dirname, 'src/rendering'),
      '@config': path.resolve(__dirname, 'src/config'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
