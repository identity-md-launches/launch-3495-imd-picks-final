import { defineConfig } from "vite";

// Relative base so the export works at a gateway subpath or an ENS name.
export default defineConfig({
  base: "./",
  esbuild: { jsx: "automatic" },
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 600 },
});
