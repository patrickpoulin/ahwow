/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages (/ahwow/) or opened from any folder.
export default defineConfig({
  base: './',
  // The MCP server in mcp/ has its own dependencies and tests.
  test: { include: ['tests/**/*.test.ts'] },
});
