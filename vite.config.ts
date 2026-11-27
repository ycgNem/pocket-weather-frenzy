import { defineConfig } from 'vite';

// Honour a PORT handed in by whatever launched the dev server (the app's preview pane does this).
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const port = Number(env?.PORT) || 5173;

export default defineConfig({
  // Relative base so the build also runs from a file path inside a desktop wrapper (M6).
  base: './',
  server: { port },
});
